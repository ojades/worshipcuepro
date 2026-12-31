<!-- src/lib/components/layout/shoot/ShootBuilder.svelte -->
<script lang="ts">
    import { untrack } from "svelte";
    import { dndzone } from "svelte-dnd-action";
    import {
        Plus,
        Play,
        ArrowLeft,
        MonitorPlay,
        Trash2,
        Save,
        X,
        Edit3,
        Type,
        Check,
        Search,
        Video,
    } from "@lucide/svelte";
    import { media } from "$lib/state/media.svelte";
    import { presentation } from "$lib/state/presentation.svelte";
    import { shootState } from "$lib/state/shoot.svelte";
    import ContextMenu, {
        type ContextMenuItem,
    } from "$lib/components/ui/ContextMenu.svelte";
    import CanvasEditor from "./CanvasEditor.svelte";

    let {
        shootId,
        initialTitle = "New Shoot",
        initialSlides = [],
        onClose,
    } = $props<{
        shootId: string;
        initialTitle?: string;
        initialSlides?: any[];
        onClose: () => void;
    }>();

    let currentId = $state(untrack(() => shootId));
    let title = $state(untrack(() => initialTitle));
    let shootSlides = $state<any[]>(untrack(() => initialSlides));

    // UI States
    let editingSlideId = $state<string | null>(null);
    let editingSlide = $derived(
        shootSlides.find((s) => s.id === editingSlideId),
    );

    // Asset Pool filters
    let poolSearch = $state("");
    let poolType = $state<"all" | "image" | "video">("all");
    let poolCategory = $state("All");

    let filteredPool = $derived.by(() => {
        const query = poolSearch.trim().toLowerCase();
        return media.allMedia.filter(
            (m) =>
                (poolType === "all" || m.type === poolType) &&
                (poolCategory === "All" || m.category === poolCategory) &&
                (m.filename || "").toLowerCase().includes(query),
        );
    });

    // How many times each media item is already used in this shoot
    let usageCounts = $derived.by(() => {
        const counts: Record<string, number> = {};
        for (const slide of shootSlides) {
            if (slide.media_id)
                counts[slide.media_id] = (counts[slide.media_id] || 0) + 1;
        }
        return counts;
    });

    function clearPoolFilters() {
        poolSearch = "";
        poolType = "all";
        poolCategory = "All";
    }

    let contextMenu = $state({
        visible: false,
        x: 0,
        y: 0,
        activeSlide: null as any,
    });

    // --- NEW: Lazy Load Action for Media ---
    function lazyLoadMedia(
        node: HTMLImageElement | HTMLVideoElement,
        src: string | null | undefined,
    ) {
        if (!src) return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (src && entries[0].isIntersecting) {
                    node.src = src;
                    observer.disconnect();
                }
            },
            { rootMargin: "300px" },
        );

        observer.observe(node);

        return {
            update(newSrc: string | null | undefined) {
                if (newSrc && newSrc !== src) {
                    src = newSrc;
                    // If it was already loaded, update it instantly
                    if (node.src) node.src = newSrc;
                }
            },
            destroy() {
                observer.disconnect();
            },
        };
    }

    async function saveShoot() {
        const savedId = await shootState.saveShoot(
            currentId,
            title,
            shootSlides,
        );
        if (savedId) currentId = savedId;
    }

    async function saveAndClose() {
        await saveShoot();
        onClose();
    }

    async function saveAndFire() {
        await saveShoot();
        const cue = await shootState.getShoot(currentId);
        presentation.fire(cue);
    }

    async function confirmDelete() {
        if (confirm("Are you sure you want to delete this shoot?")) {
            await shootState.deleteShoot(currentId);
            onClose();
        }
    }

    function addMediaToShoot(mediaItem: any) {
        shootSlides = [
            ...shootSlides,
            {
                id: crypto.randomUUID(),
                media_id: mediaItem.id,
                filepath: mediaItem.filepath,
                media_type: mediaItem.type,
                asset_url: mediaItem.asset_url,
                text_content: "",
            },
        ];
    }

    function addTextOnlySlide() {
        const newSlide = {
            id: crypto.randomUUID(),
            media_id: null,
            filepath: null,
            media_type: null,
            asset_url: null,
            text_content: "<p>New Text Slide</p>",
        };
        shootSlides = [...shootSlides, newSlide];
        editingSlideId = newSlide.id; // Auto-open editor
    }

    function handleDndConsider(e: CustomEvent) {
        shootSlides = e.detail.items;
    }
    function handleDndFinalize(e: CustomEvent) {
        shootSlides = e.detail.items;
    }

    function removeSlide(slideId: string) {
        shootSlides = shootSlides.filter((s) => s.id !== slideId);
        if (editingSlideId === slideId) editingSlideId = null;
        closeContextMenu();
    }

    async function handleBack() {
        if (editingSlideId) {
            editingSlideId = null;
            return;
        }

        const isDefaultTitle = title.startsWith("New Shoot");
        const isEmpty = shootSlides.length === 0;

        if (isEmpty && isDefaultTitle) {
            onClose();
            return;
        }

        await saveShoot();
        onClose();
    }

    function openContextMenu(e: MouseEvent, slide: any) {
        e.preventDefault();
        e.stopPropagation();
        contextMenu = {
            visible: true,
            x: e.clientX,
            y: e.clientY,
            activeSlide: slide,
        };
    }

    function closeContextMenu() {
        contextMenu.visible = false;
    }

    function updateSlideText(html: string) {
        if (!editingSlideId) return;
        const index = shootSlides.findIndex((s) => s.id === editingSlideId);
        if (index > -1) {
            shootSlides[index].text_content = html;
            shootSlides = [...shootSlides];
        }
    }

    let menuItems = $derived<ContextMenuItem[]>(
        contextMenu.activeSlide
            ? [
                  {
                      type: "action",
                      label: "Edit Canvas",
                      icon: Edit3,
                      onClick: () => {
                          editingSlideId = contextMenu.activeSlide.id;
                          closeContextMenu();
                      },
                  },
                  { type: "divider" },
                  {
                      type: "action",
                      label: "Move to Front",
                      onClick: () => {
                          /* Handle sorting */ closeContextMenu();
                      },
                  },
                  {
                      type: "action",
                      label: "Move to Back",
                      onClick: () => {
                          /* Handle sorting */ closeContextMenu();
                      },
                  },
                  { type: "divider" },
                  {
                      type: "action",
                      label: "Remove Slide",
                      icon: Trash2,
                      danger: true,
                      onClick: () => removeSlide(contextMenu.activeSlide.id),
                  },
              ]
            : [],
    );
</script>

<div class="flex h-full animate-in fade-in zoom-in-95 duration-200 w-full">
    <!-- LEFT PANE: Media Pool (Hidden when editing a slide to maximize canvas space) -->
    {#if !editingSlideId}
        <div
            class="w-1/3 max-w-sm border-r border-border flex flex-col bg-card/30"
        >
            <div
                class="p-4 border-b border-border bg-background/50 flex justify-between items-center"
            >
                <h2
                    class="font-bold text-sm text-muted-foreground uppercase tracking-wider"
                >
                    Asset Pool
                </h2>
                <span class="text-xs text-muted-foreground tabular-nums">
                    {filteredPool.length} of {media.allMedia.length}
                </span>
            </div>

            <div class="p-4 pb-0">
                <button
                    onclick={addTextOnlySlide}
                    class="w-full flex items-center justify-center gap-2 py-3 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg text-sm font-semibold text-zinc-300 transition-colors"
                >
                    <Type size={16} /> Add Blank Text Slide
                </button>
            </div>

            <div class="p-4 pb-3 space-y-2 border-b border-border shrink-0">
                <div class="relative">
                    <Search
                        class="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none"
                        size={16}
                    />
                    <input
                        type="text"
                        placeholder="Search media..."
                        aria-label="Search media"
                        bind:value={poolSearch}
                        class="w-full bg-zinc-900 border border-zinc-800 rounded-lg pl-9 pr-9 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:border-violet-600 focus:ring-1 focus:ring-violet-600 outline-none"
                    />
                    {#if poolSearch}
                        <button
                            onclick={() => (poolSearch = "")}
                            class="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-200"
                            aria-label="Clear search"
                        >
                            <X size={14} />
                        </button>
                    {/if}
                </div>

                <div class="flex flex-wrap gap-2">
                    <div
                        class="flex bg-zinc-900 border border-zinc-800 rounded-lg p-0.5"
                    >
                        {#each [{ value: "all", label: "All" }, { value: "image", label: "Images" }, { value: "video", label: "Videos" }] as const as option (option.value)}
                            <button
                                onclick={() => (poolType = option.value)}
                                aria-pressed={poolType === option.value}
                                class="px-2.5 py-1 rounded-md text-xs font-medium transition-colors {poolType ===
                                option.value
                                    ? 'bg-zinc-700 text-zinc-100'
                                    : 'text-zinc-400 hover:text-zinc-200'}"
                            >
                                {option.label}
                            </button>
                        {/each}
                    </div>
                    <select
                        bind:value={poolCategory}
                        aria-label="Filter by category"
                        class="flex-1 min-w-28 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-300 focus:border-violet-600 outline-none"
                    >
                        <option value="All">All categories</option>
                        {#each media.categories as category (category)}
                            <option value={category}>{category}</option>
                        {/each}
                    </select>
                </div>
            </div>

            <div class="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4">
                {#if filteredPool.length === 0}
                    <div class="py-10 text-center text-sm text-muted-foreground">
                        {#if media.allMedia.length === 0}
                            No media imported yet.
                        {:else}
                            <p>No media matches your filters.</p>
                            <button
                                onclick={clearPoolFilters}
                                class="mt-2 text-zinc-200 underline underline-offset-4 hover:text-white"
                            >
                                Clear filters
                            </button>
                        {/if}
                    </div>
                {:else}
                    <div class="grid grid-cols-2 gap-3 auto-rows-max">
                        {#each filteredPool as mediaItem (mediaItem.id)}
                            <button
                                class="group min-w-0 text-left"
                                title={mediaItem.filename}
                                aria-label={`Add ${mediaItem.filename} to shoot`}
                                onclick={() => addMediaToShoot(mediaItem)}
                            >
                                <div
                                    class="relative aspect-video bg-zinc-900 rounded-lg overflow-hidden border border-border group-hover:border-neon-cyan transition-colors"
                                >
                                    {#if mediaItem.type === "video" && !mediaItem.thumbnail_url}
                                        <!-- svelte-ignore a11y_media_has_caption -->
                                        <video
                                            use:lazyLoadMedia={`${mediaItem.asset_url}#t=0.1`}
                                            class="absolute inset-0 w-full h-full object-cover"
                                            muted
                                            playsinline
                                            preload="metadata"
                                        ></video>
                                    {:else}
                                        <img
                                            use:lazyLoadMedia={mediaItem.type ===
                                            "video"
                                                ? mediaItem.thumbnail_url
                                                : mediaItem.asset_url}
                                            alt=""
                                            class="absolute inset-0 w-full h-full object-cover"
                                        />
                                    {/if}

                                    {#if mediaItem.type === "video"}
                                        <span
                                            class="absolute bottom-1 left-1 p-1 rounded bg-black/70 text-white"
                                        >
                                            <Video size={12} />
                                        </span>
                                    {/if}
                                    {#if usageCounts[mediaItem.id]}
                                        <span
                                            class="absolute top-1 right-1 z-10 flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-neon-violet text-white text-[10px] font-bold"
                                            title={`Used ${usageCounts[mediaItem.id]} time(s) in this shoot`}
                                        >
                                            <Check size={10} />
                                            {usageCounts[mediaItem.id]}
                                        </span>
                                    {/if}
                                    <div
                                        class="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                                    >
                                        <Plus size={24} class="text-white" />
                                    </div>
                                </div>
                                <p
                                    class="mt-1 text-xs text-zinc-400 group-hover:text-zinc-100 truncate"
                                >
                                    {mediaItem.filename}
                                </p>
                            </button>
                        {/each}
                    </div>
                {/if}
            </div>
        </div>
    {/if}

    <!-- RIGHT PANE: Storyboard / Editor -->
    <div class="flex-1 flex flex-col bg-background relative transition-all">
        <!-- HEADER -->
        <div
            class="px-6 py-4 border-b border-border flex items-center justify-between bg-card/10 shrink-0"
        >
            <div class="flex items-center gap-4">
                <button
                    onclick={handleBack}
                    class="p-2 hover:bg-zinc-800 text-muted-foreground hover:text-foreground rounded-lg transition-colors"
                    title={editingSlideId
                        ? "Back to Storyboard"
                        : "Save & Close"}
                >
                    <ArrowLeft size={20} />
                </button>

                {#if editingSlideId}
                    <div class="text-xl font-bold text-foreground">
                        Canvas Editor
                    </div>
                {:else}
                    <input
                        type="text"
                        bind:value={title}
                        class="text-xl font-bold bg-transparent outline-none border-b border-transparent focus:border-neon-violet pb-0.5 text-foreground placeholder:text-muted-foreground/50"
                        placeholder="Shoot Title..."
                    />
                {/if}
            </div>

            <div class="flex items-center gap-3">
                {#if !editingSlideId}
                    <button
                        onclick={confirmDelete}
                        class="text-muted-foreground hover:text-red-400 p-2 hover:bg-red-400/10 rounded-lg transition-colors"
                        title="Delete Shoot"
                    >
                        <Trash2 size={18} />
                    </button>
                    <div class="w-px h-6 bg-border mx-1"></div>
                    <button
                        onclick={saveShoot}
                        class="bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white px-4 py-2 rounded-lg flex items-center gap-2 font-medium text-sm transition-all"
                    >
                        <Save size={16} /> Save
                    </button>
                    <button
                        onclick={saveAndFire}
                        class="bg-neon-violet/10 text-neon-violet border border-neon-violet/30 hover:bg-neon-violet hover:text-white px-4 py-2 rounded-lg flex items-center gap-2 font-semibold text-sm transition-all"
                    >
                        <Play size={16} class="fill-current" /> Fire Shoot
                    </button>
                {:else}
                    <button
                        onclick={() => (editingSlideId = null)}
                        class="bg-neon-cyan/10 text-neon-cyan border border-neon-cyan/30 hover:bg-neon-cyan hover:text-black px-4 py-2 rounded-lg flex items-center gap-2 font-semibold text-sm transition-all"
                    >
                        <Check size={16} /> Save
                    </button>
                {/if}
            </div>
        </div>

        <!-- CONTENT AREA -->
        <div
            class="flex-1 p-6 overflow-y-auto custom-scrollbar flex flex-col items-center"
        >
            {#if editingSlideId && editingSlide}
                <!-- ================= CANVAS EDITOR (CLEANED UP) ================= -->
                <CanvasEditor slide={editingSlide} onUpdate={updateSlideText} />
            {:else}
                <!-- ================= GRID VIEW ================= -->
                {#if shootSlides.length === 0}
                    <div
                        class="flex-1 flex flex-col items-center justify-center text-muted-foreground opacity-60 w-full h-full"
                    >
                        <MonitorPlay size={48} class="mb-4 opacity-20" />
                        <p class="font-medium">No slides in this shoot yet</p>
                    </div>
                {:else}
                    <div
                        class="w-full grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 outline-none pb-24"
                        use:dndzone={{
                            items: shootSlides,
                            flipDurationMs: 200,
                        }}
                        onconsider={handleDndConsider}
                        onfinalize={handleDndFinalize}
                    >
                        {#each shootSlides as slide (slide.id)}
                            {@const preview = media.getPreview(slide)}
                            <!-- svelte-ignore a11y_no_static_element_interactions -->
                            <div
                                class="relative aspect-video bg-black rounded-lg overflow-hidden border border-zinc-800 shadow-sm cursor-grab active:cursor-grabbing group flex items-center justify-center text-center"
                                oncontextmenu={(e) => openContextMenu(e, slide)}
                            >
                                <!-- Background Preview -->
                                {#if preview?.type === "video"}
                                    <!-- svelte-ignore a11y_media_has_caption -->
                                    <video
                                        use:lazyLoadMedia={preview.url}
                                        class="absolute inset-0 w-full h-full object-cover opacity-50"
                                        muted
                                        preload="metadata"
                                    ></video>
                                {:else if preview}
                                    <img
                                        use:lazyLoadMedia={preview.url}
                                        alt="slide"
                                        class="absolute inset-0 w-full h-full object-cover opacity-50"
                                    />
                                {/if}

                                <!-- Text Preview (Strip HTML for thumbnail readability) -->
                                {#if slide.text_content}
                                    <div
                                        class="relative z-10 p-2 text-white font-bold text-[10px] leading-tight line-clamp-3"
                                    >
                                        {@html slide.text_content}
                                    </div>
                                {/if}

                                <div
                                    class="absolute top-2 left-2 bg-black/70 px-2 py-0.5 rounded text-[10px] font-bold text-white z-20"
                                >
                                    {shootSlides.indexOf(slide) + 1}
                                </div>

                                <!-- Hover Actions -->
                                <div
                                    class="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3 z-30"
                                >
                                    <button
                                        class="w-10 h-10 bg-zinc-800 hover:bg-neon-cyan hover:text-black text-white rounded-full flex items-center justify-center shadow-lg transition-colors"
                                        onclick={() =>
                                            (editingSlideId = slide.id)}
                                        title="Edit Canvas"
                                    >
                                        <Edit3 size={16} />
                                    </button>
                                    <button
                                        class="w-10 h-10 bg-zinc-800 hover:bg-red-500 text-white rounded-full flex items-center justify-center shadow-lg transition-colors"
                                        onclick={() => removeSlide(slide.id)}
                                        title="Remove Slide"
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                            </div>
                        {/each}
                    </div>
                {/if}
            {/if}
        </div>
    </div>
</div>

<ContextMenu
    visible={contextMenu.visible}
    x={contextMenu.x}
    y={contextMenu.y}
    items={menuItems}
    onClose={closeContextMenu}
/>
