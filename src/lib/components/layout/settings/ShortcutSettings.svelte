<!-- src/lib/components/layout/settings/ShortcutSettings.svelte -->
<script lang="ts">
    import {
        SHORTCUTS,
        getShortcutBadgeKeys,
        isMac as defaultIsMac,
        type ShortcutDef,
    } from "$lib/utils/shortcuts";
    import {
        Keyboard,
        Search,
        Monitor,
        Navigation,
        LayoutGrid,
        Edit3,
        Command,
        Laptop,
        Sparkles,
        X,
    } from "@lucide/svelte";

    let searchQuery = $state("");
    let selectedCategory = $state<string>("all");
    let isMacOverride = $state<boolean | null>(null);

    // Derived active platform (Mac vs Windows/Linux)
    let isMac = $derived(
        isMacOverride !== null ? isMacOverride : defaultIsMac,
    );

    interface ShortcutItem {
        id: string;
        title: string;
        description: string;
        shortcut?: ShortcutDef;
        badges?: string[];
        badgeVariants?: string[][]; // For multiple alternative key combinations
    }

    interface ShortcutCategoryGroup {
        id: string;
        title: string;
        description: string;
        icon: any;
        items: ShortcutItem[];
    }

    const shortcutGroups: ShortcutCategoryGroup[] = [
        {
            id: "global",
            title: "Global Output Actions",
            description: "Control live presentation playback and screen overlays",
            icon: Monitor,
            items: [
                {
                    id: "blackout",
                    title: "Blackout Output",
                    description: "Toggle blackout overlay on presentation screens",
                    shortcut: SHORTCUTS.BLACKOUT,
                },
                {
                    id: "clear_text",
                    title: "Clear Slide Text",
                    description: "Hide slide text while keeping active background media running",
                    shortcut: SHORTCUTS.CLEAR_TEXT,
                },
                {
                    id: "clear_cue",
                    title: "Clear Active Cue",
                    description: "Unfire active cue and stop current presentation output",
                    shortcut: SHORTCUTS.CLEAR_CUE,
                },
                {
                    id: "display_menu",
                    title: "Display Settings Menu",
                    description: "Toggle projector and stage monitor window management",
                    shortcut: SHORTCUTS.DISPLAY_MENU,
                },
                {
                    id: "quick_finder",
                    title: "Quick Finder Search",
                    description: "Open global search for songs, scripture, and media assets",
                    shortcut: SHORTCUTS.QUICK_FINDER,
                },
            ],
        },
        {
            id: "presentation",
            title: "Presentation Navigation",
            description: "Control active slide deck, sections, and slide transitions",
            icon: Navigation,
            items: [
                {
                    id: "next_slide",
                    title: "Next Slide",
                    description: "Advance to the next slide in the active cue",
                    badgeVariants: [["→"], ["Space"]],
                },
                {
                    id: "prev_slide",
                    title: "Previous Slide",
                    description: "Go back to the previous slide in the active cue",
                    shortcut: SHORTCUTS.PREV_SLIDE,
                },
                {
                    id: "next_section",
                    title: "Next Section",
                    description: "Jump to the first slide of the next section (Verse, Chorus, etc.)",
                    shortcut: SHORTCUTS.NEXT_SECTION,
                },
                {
                    id: "prev_section",
                    title: "Previous Section",
                    description: "Jump to the first slide of the previous section",
                    shortcut: SHORTCUTS.PREV_SECTION,
                },
                {
                    id: "first_section",
                    title: "First Section",
                    description: "Jump directly to the first section of the active cue",
                    shortcut: SHORTCUTS.FIRST_SECTION,
                },
                {
                    id: "last_section",
                    title: "Last Section",
                    description: "Jump directly to the last section of the active cue",
                    shortcut: SHORTCUTS.LAST_SECTION,
                },
                {
                    id: "first_slide_section",
                    title: "First Slide in Section",
                    description: "Jump to the first slide within the current section",
                    shortcut: SHORTCUTS.FIRST_SLIDE_SECTION,
                },
                {
                    id: "last_slide_section",
                    title: "Last Slide in Section",
                    description: "Jump to the last slide within the current section",
                    shortcut: SHORTCUTS.LAST_SLIDE_SECTION,
                },
                {
                    id: "direct_section",
                    title: "Jump to Section 1–9",
                    description: "Press number key 1 through 9 to jump directly to section index",
                    badgeVariants: [["1"], ["-"], ["9"]],
                },
            ],
        },
        {
            id: "sidebar",
            title: "App Navigation",
            description: "Quickly switch between main application sections",
            icon: LayoutGrid,
            items: [
                {
                    id: "nav_cues",
                    title: "Go to Cues (Live Operator)",
                    description: "Navigate to the primary live cue operator workspace",
                    shortcut: SHORTCUTS.NAV_CUES,
                },
                {
                    id: "nav_lyrics",
                    title: "Go to Lyrics Library",
                    description: "Navigate to the song database and lyrics manager",
                    shortcut: SHORTCUTS.NAV_LYRICS,
                },
                {
                    id: "nav_bibles",
                    title: "Go to Bible Translations",
                    description: "Navigate to the scripture search and reader view",
                    shortcut: SHORTCUTS.NAV_BIBLES,
                },
                {
                    id: "nav_media",
                    title: "Go to Media Manager",
                    description: "Navigate to video loops, backgrounds, and graphics",
                    shortcut: SHORTCUTS.NAV_MEDIA,
                },
                {
                    id: "nav_shoots",
                    title: "Go to Shoots Builder",
                    description: "Navigate to custom slide deck and shoot sequence builder",
                    shortcut: SHORTCUTS.NAV_SHOOTS,
                },
                {
                    id: "nav_settings",
                    title: "Go to Settings",
                    description: "Navigate to application settings and preferences",
                    shortcut: SHORTCUTS.NAV_SETTINGS,
                },
            ],
        },
        {
            id: "editing",
            title: "Operator Editing & Tools",
            description: "Live slide text editing, verse jumps, and modal dialog shortcuts",
            icon: Edit3,
            items: [
                {
                    id: "quick_edit",
                    title: "Quick Edit Slide",
                    description: "Open live inline text editor for active slide",
                    shortcut: SHORTCUTS.QUICK_EDIT,
                },
                {
                    id: "save_edit",
                    title: "Save Edit",
                    description: "Save live edits and push updates to presentation output",
                    shortcut: SHORTCUTS.SAVE_EDIT,
                },
                {
                    id: "verse_jump",
                    title: "Verse / Lyric Jump",
                    description: "Open quick jump bar to jump directly to verse or lyric phrase",
                    badgeVariants: [["/"], ["F"]],
                },
                {
                    id: "escape",
                    title: "Cancel / Close",
                    description: "Cancel active edit mode, close Quick Finder, or dismiss dialogs",
                    shortcut: SHORTCUTS.ESCAPE,
                },
            ],
        },
    ];

    // Filter categories based on search query & tab filter
    let filteredGroups = $derived.by(() => {
        const query = searchQuery.toLowerCase().trim();

        return shortcutGroups
            .filter(
                (group) =>
                    selectedCategory === "all" || group.id === selectedCategory,
            )
            .map((group) => {
                const matchingItems = group.items.filter((item) => {
                    if (!query) return true;

                    const titleMatch = item.title
                        .toLowerCase()
                        .includes(query);
                    const descMatch = item.description
                        .toLowerCase()
                        .includes(query);

                    // Key string match
                    let keyMatch = false;
                    if (item.shortcut) {
                        const keys = getShortcutBadgeKeys(
                            item.shortcut,
                            isMac,
                        );
                        keyMatch = keys.some((k) =>
                            k.toLowerCase().includes(query),
                        );
                    } else if (item.badges) {
                        keyMatch = item.badges.some((k) =>
                            k.toLowerCase().includes(query),
                        );
                    } else if (item.badgeVariants) {
                        keyMatch = item.badgeVariants.some((variant) =>
                            variant.some((k) =>
                                k.toLowerCase().includes(query),
                            ),
                        );
                    }

                    return titleMatch || descMatch || keyMatch;
                });

                return {
                    ...group,
                    items: matchingItems,
                };
            })
            .filter((group) => group.items.length > 0);
    });

    let totalShortcutsCount = $derived(
        shortcutGroups.reduce((acc, g) => acc + g.items.length, 0),
    );
</script>

<div class="animate-in fade-in duration-300 w-full max-w-4xl space-y-8 pb-10">
    <!-- Header Section -->
    <div class="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div>
            <h1 class="text-2xl font-bold text-foreground mb-2 flex items-center gap-2.5">
                <Keyboard class="text-neon-violet" size={26} />
                Keyboard Shortcuts Reference
            </h1>
            <p class="text-sm text-muted-foreground max-w-2xl">
                Master these hotkeys to operate worship cues, navigate screens, and control live presentation outputs seamlessly.
            </p>
        </div>

        <!-- Platform OS Switcher -->
        <div class="flex items-center gap-1.5 bg-card/70 border border-border p-1 rounded-xl shrink-0 self-start">
            <button
                onclick={() => (isMacOverride = true)}
                class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer
                {isMac
                    ? 'bg-neon-violet/20 text-neon-violet shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'}"
            >
                <Command size={14} />
                macOS
            </button>
            <button
                onclick={() => (isMacOverride = false)}
                class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer
                {!isMac
                    ? 'bg-neon-violet/20 text-neon-violet shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'}"
            >
                <Laptop size={14} />
                Windows / Linux
            </button>
        </div>
    </div>

    <!-- Search & Filter Bar -->
    <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <!-- Search Input -->
        <div class="relative flex-1">
            <Search
                size={16}
                class="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
            />
            <input
                type="text"
                bind:value={searchQuery}
                placeholder="Search shortcuts by name, action, or key..."
                class="w-full bg-card/60 border border-border rounded-xl pl-10 pr-9 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-neon-violet focus:ring-1 focus:ring-neon-violet transition-colors outline-none"
            />
            {#if searchQuery}
                <button
                    onclick={() => (searchQuery = "")}
                    class="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 rounded-md"
                >
                    <X size={14} />
                </button>
            {/if}
        </div>

        <!-- Category Tabs -->
        <div class="flex items-center gap-1 bg-card/50 border border-border p-1 rounded-xl overflow-x-auto">
            <button
                onclick={() => (selectedCategory = "all")}
                class="px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap
                {selectedCategory === 'all'
                    ? 'bg-zinc-800 text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'}"
            >
                All ({totalShortcutsCount})
            </button>
            {#each shortcutGroups as group}
                <button
                    onclick={() => (selectedCategory = group.id)}
                    class="px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap
                    {selectedCategory === group.id
                        ? 'bg-zinc-800 text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'}"
                >
                    {group.title.split(" ")[0]} ({group.items.length})
                </button>
            {/each}
        </div>
    </div>

    <!-- Shortcut Groups List -->
    {#if filteredGroups.length === 0}
        <div class="bg-card/40 border border-border rounded-xl p-10 text-center flex flex-col items-center justify-center space-y-3">
            <div class="p-3 bg-zinc-900/80 rounded-full text-muted-foreground">
                <Keyboard size={28} />
            </div>
            <h3 class="text-base font-semibold text-foreground">No matching shortcuts found</h3>
            <p class="text-sm text-muted-foreground max-w-sm">
                Try searching for something else like "slide", "blackout", "cmd", or "edit".
            </p>
            <button
                onclick={() => {
                    searchQuery = "";
                    selectedCategory = "all";
                }}
                class="px-4 py-2 bg-zinc-800 text-xs font-semibold rounded-lg hover:bg-zinc-700 text-foreground transition-colors cursor-pointer"
            >
                Reset Search Filters
            </button>
        </div>
    {:else}
        <div class="space-y-8">
            {#each filteredGroups as group (group.id)}
                <div class="space-y-3">
                    <!-- Group Header -->
                    <div class="flex items-center justify-between border-b border-border/60 pb-2">
                        <div class="flex items-center gap-2">
                            <div class="p-1.5 bg-neon-violet/10 text-neon-violet rounded-lg">
                                <group.icon size={18} />
                            </div>
                            <div>
                                <h2 class="text-base font-bold text-foreground">
                                    {group.title}
                                </h2>
                                <p class="text-xs text-muted-foreground">
                                    {group.description}
                                </p>
                            </div>
                        </div>
                        <span class="text-xs font-mono text-muted-foreground bg-card px-2.5 py-1 rounded-full border border-border">
                            {group.items.length} {group.items.length === 1 ? 'shortcut' : 'shortcuts'}
                        </span>
                    </div>

                    <!-- Items Grid -->
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {#each group.items as item (item.id)}
                            <div class="bg-card/70 border border-border/80 rounded-xl p-4 flex items-center justify-between gap-4 transition-all hover:border-zinc-700 hover:bg-card">
                                <div class="min-w-0 flex-1">
                                    <h3 class="text-sm font-semibold text-foreground truncate">
                                        {item.title}
                                    </h3>
                                    <p class="text-xs text-muted-foreground line-clamp-2 mt-0.5">
                                        {item.description}
                                    </p>
                                </div>

                                <!-- Key Badges -->
                                <div class="flex items-center gap-1.5 shrink-0">
                                    {#if item.shortcut}
                                        {@const keys = getShortcutBadgeKeys(item.shortcut, isMac)}
                                        {#each keys as key}
                                            <kbd class="min-w-[28px] h-7 px-2 flex items-center justify-center bg-zinc-900 border border-zinc-700/80 rounded-md text-xs font-mono font-semibold text-zinc-100 shadow-[0_2px_0_rgba(0,0,0,0.4)]">
                                                {key}
                                            </kbd>
                                        {/each}
                                    {:else if item.badgeVariants}
                                        {#each item.badgeVariants as variant, vIdx}
                                            {#if vIdx > 0}
                                                <span class="text-xs text-muted-foreground font-medium px-0.5">or</span>
                                            {/if}
                                            <div class="flex items-center gap-1">
                                                {#each variant as key}
                                                    <kbd class="min-w-[28px] h-7 px-2 flex items-center justify-center bg-zinc-900 border border-zinc-700/80 rounded-md text-xs font-mono font-semibold text-zinc-100 shadow-[0_2px_0_rgba(0,0,0,0.4)]">
                                                        {key}
                                                    </kbd>
                                                {/each}
                                            </div>
                                        {/each}
                                    {:else if item.badges}
                                        {#each item.badges as key}
                                            <kbd class="min-w-[28px] h-7 px-2 flex items-center justify-center bg-zinc-900 border border-zinc-700/80 rounded-md text-xs font-mono font-semibold text-zinc-100 shadow-[0_2px_0_rgba(0,0,0,0.4)]">
                                                {key}
                                            </kbd>
                                        {/each}
                                    {/if}
                                </div>
                            </div>
                        {/each}
                    </div>
                </div>
            {/each}
        </div>
    {/if}

    <!-- Quick Tip Box -->
    <div class="bg-card/40 border border-border/80 rounded-xl p-4 flex items-start gap-3">
        <Sparkles class="text-amber-400 shrink-0 mt-0.5" size={18} />
        <div class="text-xs text-muted-foreground leading-relaxed">
            <span class="font-semibold text-foreground">Operator Tip:</span> Keyboard shortcuts are globally enabled when viewing live cue screens. In input fields (such as slide quick edit or bible search), standard typing takes precedence so shortcuts won't interrupt text input.
        </div>
    </div>
</div>
