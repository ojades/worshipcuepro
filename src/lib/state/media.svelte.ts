// src/lib/state/media.svelte.ts
import { open } from "@tauri-apps/plugin-dialog";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { mkdir, exists, remove, writeFile } from "@tauri-apps/plugin-fs";
import { join } from "@tauri-apps/api/path";
import { systemState } from "$lib/state/system.svelte"; // <-- NEW IMPORT
import { settingsState } from "$lib/state/settings.svelte";
import {
  fetchAllMediaAPI,
  updateCategoryByNameAPI,
  updateMediaThumbnailAPI,
  bulkInsertMediaAPI,
  bulkUpdateMediaCategoryAPI,
  fetchMediaPathsAPI,
  bulkDeleteMediaAPI,
  type MediaInsert,
} from "$lib/commands/media-db";

export interface Media {
  id: string;
  filename: string;
  filepath: string;
  asset_url?: string;
  type: string;
  category: string;
  thumbnail_path?: string | null;
  thumbnail_url?: string;
}

export const DEFAULT_CATEGORIES = [
  "Uncategorized",
  "Worship",
  "Sermon",
  "Announcements",
  "Countdowns",
  "Logos",
];

function base64ToUint8Array(base64DataUrl: string) {
  const base64 = base64DataUrl.split(",")[1];
  const raw = atob(base64);
  const array = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) {
    array[i] = raw.charCodeAt(i);
  }
  return array;
}

class MediaState {
  allMedia = $state<Media[]>([]);
  activeMedia = $state<Media | null>(null);
  isImporting = $state(false);
  private _isProcessingThumbs = false;

  savedCategories = $state<string[]>([]);
  isDownloadingYoutube = $state(false);
  importProgress = $state<{
    current: number;
    total: number;
    filename: string;
  } | null>(null);

  categories = $derived.by(() => {
    const usedCategories = this.allMedia.map((m) => m.category).filter(Boolean);
    return Array.from(
      new Set(["Uncategorized", ...this.savedCategories, ...usedCategories]),
    ).sort();
  });

  async loadCategories() {
    const stored = await settingsState.getDbSetting("media_categories", "");
    if (stored) {
      this.savedCategories = JSON.parse(stored);
    } else {
      this.savedCategories = [...DEFAULT_CATEGORIES];
      await this.saveCategories();
    }
  }

  async saveCategories() {
    await settingsState.setDbSetting(
      "media_categories",
      JSON.stringify(this.savedCategories),
    );
  }

  async addCategory(name: string) {
    if (settingsState.isReadOnly) {
      systemState.addAlert({
        message: "Cannot add category: Database is in Read-Only mode.",
        type: "warning",
      });
      return;
    }

    const trimmed = name.trim();
    if (trimmed && !this.savedCategories.includes(trimmed)) {
      this.savedCategories.push(trimmed);
      await this.saveCategories();
    }
  }

  async renameCategory(oldName: string, newName: string) {
    if (settingsState.isReadOnly) {
      systemState.addAlert({
        message: "Cannot rename category: Database is in Read-Only mode.",
        type: "warning",
      });
      return;
    }

    const trimmed = newName.trim();
    if (!trimmed || oldName === "Uncategorized" || oldName === trimmed) return;

    const index = this.savedCategories.indexOf(oldName);
    if (index !== -1) {
      this.savedCategories[index] = trimmed;
    } else if (!this.savedCategories.includes(trimmed)) {
      this.savedCategories.push(trimmed);
    }
    await this.saveCategories();

    await updateCategoryByNameAPI(oldName, trimmed);
    await this.loadAll();
  }

  async deleteCategory(
    name: string,
    fallbackCategory: string = "Uncategorized",
  ) {
    if (settingsState.isReadOnly) {
      systemState.addAlert({
        message: "Cannot delete category: Database is in Read-Only mode.",
        type: "warning",
      });
      return;
    }

    if (name === "Uncategorized") return;

    this.savedCategories = this.savedCategories.filter((c) => c !== name);
    await this.saveCategories();

    await updateCategoryByNameAPI(name, fallbackCategory);
    await this.loadAll();
  }

  async loadAll() {
    if (this.savedCategories.length === 0) {
      await this.loadCategories();
    }

    const results = await fetchAllMediaAPI();

    const workspace = settingsState.workspacePath;
    let mediaDirPath = workspace ? await join(workspace, "media") : "";
    let thumbDirPath = workspace ? await join(mediaDirPath, "thumbnails") : "";

    const processedMedia = await Promise.all(
      results.map(async (media) => {
        let absolutePath = media.filepath;
        let absoluteThumbPath = media.thumbnail_path;

        if (workspace) {
          if (!absolutePath.includes("/") && !absolutePath.includes("\\")) {
            absolutePath = await join(mediaDirPath, media.filepath);
          }
          if (
            absoluteThumbPath &&
            !absoluteThumbPath.includes("/") &&
            !absoluteThumbPath.includes("\\")
          ) {
            absoluteThumbPath = await join(thumbDirPath, absoluteThumbPath);
          }
        }

        return {
          ...media,
          category: media.category || "Uncategorized",
          filepath: absolutePath,
          asset_url: convertFileSrc(absolutePath),
          thumbnail_url: absoluteThumbPath
            ? convertFileSrc(absoluteThumbPath)
            : undefined,
        };
      }),
    );

    this.allMedia = processedMedia;

    // We only want to generate thumbnails locally if we aren't in Read-Only mode
    // (So we don't accidentally write to the DB)
    if (!settingsState.isReadOnly) {
      this.processMissingThumbnails();
    }
  }

  private async processMissingThumbnails() {
    if (this._isProcessingThumbs) return;
    this._isProcessingThumbs = true;

    try {
      const workspace = settingsState.workspacePath;
      if (!workspace) return;

      const mediaDirPath = await join(workspace, "media");
      const thumbsDirPath = await join(mediaDirPath, "thumbnails");

      if (!(await exists(thumbsDirPath))) {
        await mkdir(thumbsDirPath, { recursive: true });
      }

      const missingThumbs = this.allMedia.filter(
        (m) => m.type === "video" && !m.thumbnail_path,
      );

      for (const mediaItem of missingThumbs) {
        if (!mediaItem.asset_url) continue;

        try {
          const base64Data = await this.generateVideoThumbnail(
            mediaItem.asset_url,
          );
          const bytes = base64ToUint8Array(base64Data);

          const thumbFileName = `${mediaItem.id}_thumb.jpg`;
          const absoluteThumbPath = await join(thumbsDirPath, thumbFileName);
          await writeFile(absoluteThumbPath, bytes);

          await updateMediaThumbnailAPI(mediaItem.id, thumbFileName);

          const index = this.allMedia.findIndex((m) => m.id === mediaItem.id);
          if (index !== -1) {
            this.allMedia[index].thumbnail_path = thumbFileName;
            this.allMedia[index].thumbnail_url =
              convertFileSrc(absoluteThumbPath);
          }
        } catch (e) {
          console.error(`Skipped thumbnail for ${mediaItem.filename}`, e);
        }
      }
    } finally {
      this._isProcessingThumbs = false;
    }
  }

  private async generateVideoThumbnail(videoUrl: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const video = document.createElement("video");
      video.style.display = "none";
      video.muted = true;
      video.crossOrigin = "anonymous";
      video.src = videoUrl;

      video.load();
      video.onloadeddata = () => {
        video.currentTime = Math.min(0.5, video.duration || 0.5);
      };

      video.onseeked = () => {
        try {
          const canvas = document.createElement("canvas");
          const scale = Math.min(1.0, 640 / video.videoWidth);
          canvas.width = video.videoWidth * scale;
          canvas.height = video.videoHeight * scale;

          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL("image/jpeg", 0.7);
            resolve(dataUrl);
          } else {
            reject("No canvas context");
          }
        } catch (e) {
          reject(e);
        } finally {
          video.remove();
        }
      };
      video.onerror = (e) => reject(e);
    });
  }

  // --- DOWNLOAD YOUTUBE ---
  async downloadYoutubeVideo(
    url: string,
    targetCategory: string = "Uncategorized",
  ) {
    if (settingsState.isReadOnly) {
      systemState.addAlert({
        message: "Cannot download: Database is in Read-Only mode.",
        type: "warning",
      });
      return false;
    }

    this.isDownloadingYoutube = true;
    try {
      const workspace = settingsState.workspacePath;
      if (!workspace) throw new Error("Workspace path is not configured.");

      const filename = await invoke<string>("download_youtube_video", {
        url: url,
        workspacePath: workspace,
      });

      const id = crypto.randomUUID();
      const name = filename.replace(/\.[^/.]+$/, "");

      await invoke("bulk_insert_media", {
        items: [
          {
            id: id,
            filename: name,
            filepath: filename,
            type: "video",
            category: targetCategory,
          },
        ],
      });

      await this.loadAll();
      systemState.addAlert({
        message: "YouTube video downloaded successfully.",
        type: "success",
      });
      return true;
    } catch (err) {
      console.error("YouTube download failed:", err);
      systemState.addAlert({
        message: "YouTube download failed.",
        type: "error",
      });
      return false;
    } finally {
      this.isDownloadingYoutube = false;
    }
  }

  async importMedia(targetCategory: string = "Uncategorized") {
    if (settingsState.isReadOnly) {
      systemState.addAlert({
        message: "Cannot import media: Database is in Read-Only mode.",
        type: "warning",
      });
      return;
    }

    const selected = await open({
      multiple: true,
      filters: [
        {
          name: "Media",
          extensions: [
            "mp4",
            "webm",
            "mov",
            "jpg",
            "jpeg",
            "png",
            "webp",
            "gif",
          ],
        },
      ],
    });

    if (!selected) return;
    const files = Array.isArray(selected) ? selected : [selected];
    if (files.length === 0) return;

    const workspace = settingsState.workspacePath;
    if (!workspace) return;

    const mediaDirPath = await join(workspace, "media");
    if (!(await exists(mediaDirPath))) {
      await mkdir(mediaDirPath, { recursive: true });
    }

    // Initialize the non-blocking progress widget
    this.importProgress = {
      current: 0,
      total: files.length,
      filename: "Preparing files...",
    };

    let importedCount = 0;
    let repairedCount = 0;
    let skippedCount = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const filePath = typeof file === "string" ? file : file.path;
      const fullFileName = filePath.split(/[/\\]/).pop() || "New Media";
      const name = fullFileName.replace(/\.[^/.]+$/, "");
      const extension = fullFileName.split(".").pop()?.toLowerCase() || "";
      const mediaType = ["mp4", "webm", "mov"].includes(extension)
        ? "video"
        : "image";

      // Update widget UI
      this.importProgress = {
        current: i + 1,
        total: files.length,
        filename: fullFileName,
      };

      const finalFilePath = await join(mediaDirPath, fullFileName);

      //Does the file exist physically? Does it exist in the DB?
      const physicalExists = await exists(finalFilePath);
      const existingDbItem = this.allMedia.find(
        (m) => m.filename.toLowerCase() === name.toLowerCase(),
      );

      // Both exist
      if (physicalExists && existingDbItem) {
        skippedCount++;
        continue;
      }

      // Physical file is missing. Copy it.
      if (!physicalExists) {
        const isAlreadyInWorkspace =
          filePath.replace(/\\/g, "/").toLowerCase() ===
          finalFilePath.replace(/\\/g, "/").toLowerCase();
        if (!isAlreadyInWorkspace) {
          try {
            await invoke("bulk_copy_media", {
              files: [[filePath, finalFilePath]],
            });
          } catch (err) {
            console.error("Failed to copy file:", err);
            continue; // Abort this file if the OS copy fails
          }
        }
      }

      // DB row is missing. Insert it.
      if (!existingDbItem) {
        await bulkInsertMediaAPI([
          {
            id: crypto.randomUUID(),
            filename: name,
            filepath: fullFileName,
            type: mediaType,
            category: targetCategory,
          },
        ]);
        importedCount++;
      } else {
        repairedCount++;
      }

      //Refresh the gallery every 5 files so the operator sees them popping in!
      if (i % 5 === 0) {
        await this.loadAll();
      }
    }

    // Final cleanup
    await this.loadAll();
    this.importProgress = null;

    if (importedCount > 0 || repairedCount > 0) {
      systemState.addAlert({
        message: `Imported ${importedCount} file(s). Repaired ${repairedCount}. Skipped ${skippedCount} exact duplicates.`,
        type: "success",
      });
    } else if (skippedCount > 0) {
      systemState.addAlert({
        message: `Skipped ${skippedCount} file(s) that were already fully synced.`,
        type: "info",
      });
    }
  }

  async updateCategories(ids: string[], newCategory: string) {
    if (settingsState.isReadOnly) {
      systemState.addAlert({
        message: "Cannot change category: Database is in Read-Only mode.",
        type: "warning",
      });
      return;
    }

    if (ids.length === 0) return;
    await bulkUpdateMediaCategoryAPI(ids, newCategory);
    await this.loadAll();
  }

  async bulkDelete(ids: string[]) {
    if (settingsState.isReadOnly) {
      systemState.addAlert({
        message: "Cannot delete media: Database is in Read-Only mode.",
        type: "warning",
      });
      return;
    }

    if (ids.length === 0) return;

    // 1. Fetch paths first so we know what to delete from disk
    const paths = await fetchMediaPathsAPI(ids);

    // 2. Delete from DB inside a fast Rust transaction
    await bulkDeleteMediaAPI(ids);

    // 3. Cleanup local files
    const workspace = settingsState.workspacePath;
    if (workspace) {
      const mediaDir = await join(workspace, "media");
      const thumbDir = await join(mediaDir, "thumbnails");

      for (const item of paths) {
        let filepath = item.filepath;
        if (!filepath.includes("/") && !filepath.includes("\\")) {
          filepath = await join(mediaDir, filepath);
        }
        if (filepath.includes(workspace)) {
          try {
            if (await exists(filepath)) await remove(filepath);
          } catch (e) {}
        }

        if (item.thumbnail_path) {
          const thumbPath = await join(thumbDir, item.thumbnail_path);
          try {
            if (await exists(thumbPath)) await remove(thumbPath);
          } catch (e) {}
        }
      }
    }

    if (this.activeMedia && ids.includes(this.activeMedia.id)) {
      this.activeMedia = null;
    }
    await this.loadAll();
    systemState.addAlert({
      message: "Media deleted successfully.",
      type: "success",
    });
  }

  async delete(id: string) {
    await this.bulkDelete([id]);
  }

  // Resolve what to show as a still preview for a media item. Videos use their
  // saved thumbnail, and only fall back to the video file if there isn't one.
  getPreview(ref: {
    media_id?: string | null;
    media_type?: string | null;
    filepath?: string | null;
  }): { type: "image" | "video"; url: string } | null {
    const item = ref.media_id
      ? this.allMedia.find((m) => m.id === ref.media_id)
      : undefined;

    if (item?.type === "video" && item.thumbnail_url) {
      return { type: "image", url: item.thumbnail_url };
    }

    // Imported presentation slides aren't in allMedia, but have absolute paths
    const isAbsolute = !!ref.filepath && /[/\\]/.test(ref.filepath);
    const url =
      item?.asset_url || (isAbsolute ? convertFileSrc(ref.filepath!) : null);
    if (!url) return null;

    return (item?.type ?? ref.media_type) === "video"
      ? { type: "video", url: `${url}#t=0.1` }
      : { type: "image", url };
  }

  setActive(media: Media | null) {
    this.activeMedia = media;
  }
}

export const media = new MediaState();
