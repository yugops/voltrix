---
name: neobrutalism
description: >-
  Neobrutalism design system and UI component styling guide for building bold, tactile, high-contrast interfaces.
  Use when styling components, buttons, cards, badges, and layouts with thick solid borders, hard unblurred offset shadows, vivid saturated palettes, and tactile depressed micro-interactions.
---

# Neobrutalism Design System Guide

Neobrutalism (also known as Neo-brutalism or Retro-digital Brutalism) merges the raw, honest structuralism of classic brutalism with modern vibrant web design, high contrast, clean typography, and tactile physical micro-interactions.

---

## 1. Core Principles

1. **High Contrast & Hard Borders**:
   - Always use thick, solid black or high-contrast dark borders: `border-2 border-black` or `border-[3px] border-black` (in dark mode: `border-2 border-white` or `border-zinc-700`).
   - Never use soft, fuzzy borders.

2. **Hard Offset Box Shadows (Zero Blur)**:
   - The hallmark of Neobrutalism is an unblurred offset drop shadow:
     - Standard: `shadow-[4px_4px_0px_0px_#000]` or `shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]`
     - Large/Prominent: `shadow-[6px_6px_0px_0px_#000]`
     - Small/Subtle: `shadow-[2px_2px_0px_0px_#000]`
     - Dark Mode Variant: `shadow-[4px_4px_0px_0px_#fff]` or `shadow-[4px_4px_0px_0px_rgba(6,182,212,0.8)]`

3. **Tactile Depress Interaction (The "Click" Feel)**:
   - Interactive elements (buttons, toggles, cards) move *into* their shadow when pressed:
     ```html
     hover:-translate-y-0.5 hover:-translate-x-0.5 hover:shadow-[5px_5px_0px_0px_#000]
     active:translate-x-1 active:translate-y-1 active:shadow-none
     transition-all duration-100 ease-out cursor-pointer
     ```

4. **Punchy, Saturated Color Palette**:
   - Primary Canvases: Off-White (`#FDFBF7`), Pure White (`#FFFFFF`), or Deep Pitch Dark (`#09090B`).
   - Accent Colors:
     - **Canary Yellow**: `#FFE600` / `#FACC15` (bg-yellow-300 / bg-amber-400)
     - **Electric Cyan**: `#00F0FF` / `#38BDF8` (bg-cyan-400)
     - **Vibrant Lime / Emerald**: `#00FF66` / `#4ADE80` (bg-emerald-400)
     - **Hot Magenta / Pink**: `#FF2E93` / `#F472B6` (bg-pink-500)
     - **Safety Orange**: `#FF6B00` / `#FB923C` (bg-orange-500)
     - **Royal Purple**: `#A855F7` (bg-purple-500)

5. **Bold, Authoritative Typography**:
   - Heavy weights: `font-black`, `font-extrabold`, `tracking-tight` or uppercase `tracking-wider`.
   - Monospace for telemetry/numbers: `font-mono font-bold`.

---

## 2. Component Recipes

### A. Neo-Button
```tsx
export const NeoButton = ({ children, variant = 'primary', onClick }: NeoButtonProps) => {
  const variantStyles = {
    primary: 'bg-yellow-400 text-black hover:bg-yellow-300',
    cyan: 'bg-cyan-400 text-black hover:bg-cyan-300',
    danger: 'bg-rose-500 text-white hover:bg-rose-400',
    dark: 'bg-zinc-900 text-white hover:bg-zinc-800',
  }[variant];

  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 font-bold font-mono text-xs uppercase tracking-wider
        border-2 border-black rounded-lg
        shadow-[3px_3px_0px_0px_#000]
        hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_0px_#000]
        active:translate-x-1 active:translate-y-1 active:shadow-none
        transition-all duration-100 cursor-pointer ${variantStyles}`}
    >
      {children}
    </button>
  );
};
```

### B. Neo-Card
```tsx
export const NeoCard = ({ title, children, badge }: NeoCardProps) => (
  <div className="p-4 bg-zinc-900 border-2 border-zinc-700 rounded-xl shadow-[4px_4px_0px_0px_rgba(255,255,255,0.15)] flex flex-col gap-3">
    <div className="flex items-center justify-between pb-2 border-b-2 border-zinc-800">
      <h4 className="font-extrabold font-mono text-sm tracking-wide text-white uppercase">
        {title}
      </h4>
      {badge && (
        <span className="px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded border border-black bg-cyan-400 text-black shadow-[2px_2px_0px_0px_#000]">
          {badge}
        </span>
      )}
    </div>
    <div className="text-zinc-300 text-xs">
      {children}
    </div>
  </div>
);
```

### C. Neo-Badge
```tsx
export const NeoBadge = ({ label, color = 'emerald' }: { label: string; color?: string }) => (
  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-mono font-black uppercase rounded-md border-2 border-black bg-emerald-400 text-black shadow-[2px_2px_0px_0px_#000]">
    {label}
  </span>
);
```

### D. Neo-Input / Slider Container
```tsx
export const NeoInputBox = ({ label, value, unit }: NeoInputBoxProps) => (
  <div className="flex items-center justify-between p-2 bg-black border-2 border-zinc-800 rounded-lg shadow-[2px_2px_0px_0px_rgba(255,255,255,0.1)]">
    <span className="text-[11px] font-mono uppercase text-zinc-400">{label}</span>
    <span className="text-xs font-mono font-bold text-cyan-300 bg-zinc-900 px-2 py-0.5 border border-zinc-700 rounded">
      {value} {unit}
    </span>
  </div>
);
```

---

## 3. Tailwind CSS Utilities
Add to your project's Tailwind or CSS whenever using Neobrutalism:
```css
/* Hard Neobrutalist Shadow Utilities */
.shadow-neo-sm {
  box-shadow: 2px 2px 0px 0px #000;
}
.shadow-neo {
  box-shadow: 4px 4px 0px 0px #000;
}
.shadow-neo-lg {
  box-shadow: 6px 6px 0px 0px #000;
}
.shadow-neo-dark {
  box-shadow: 4px 4px 0px 0px rgba(255, 255, 255, 0.2);
}
.shadow-neo-cyan {
  box-shadow: 4px 4px 0px 0px #06b6d4;
}
```
