import {
    ClipboardCheck,
    Database,
    FlaskConical,
    GitBranch,
    GitMerge,
    Globe,
    Layers,
    MonitorPlay,
    Palette,
    Rocket,
    ShieldCheck,
    Sparkles,
    Wrench,
} from '@lucide/astro';

/** Lucide icons a skill's `icon` frontmatter can name. Add new ones here only. */
const SKILL_ICONS = {
    ClipboardCheck,
    Database,
    FlaskConical,
    GitBranch,
    GitMerge,
    Globe,
    Layers,
    MonitorPlay,
    Palette,
    Rocket,
    ShieldCheck,
    Sparkles,
    Wrench,
};

/** Resolve a skill's icon name to its component, falling back to Sparkles. */
export function skillIcon(
    name: string,
): (typeof SKILL_ICONS)[keyof typeof SKILL_ICONS] {
    return SKILL_ICONS[name as keyof typeof SKILL_ICONS] ?? Sparkles;
}
