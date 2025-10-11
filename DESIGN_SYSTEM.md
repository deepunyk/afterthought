# Afterthought Design System
> A minimalist dark UI design system inspired by Linear, Raycast, and Arc Browser

**Version**: 1.0
**Last Updated**: 2025-10-10
**Philosophy**: Clean, fast, and purposeful. Every pixel serves a function.

---

## 🎨 Design Principles

### 1. **Information Density Without Clutter**
- Show the most important data first
- Use progressive disclosure for details
- Whitespace is a feature, not wasted space

### 2. **Speed Through Clarity**
- Clear visual hierarchy eliminates thinking
- Consistent patterns reduce cognitive load
- Instant feedback for all interactions

### 3. **Dark by Default, Beautiful Always**
- High contrast for readability
- Subtle accents that don't overwhelm
- Colors that mean something

### 4. **Built for Scanning**
- Users scan, they don't read
- Important info should pop in <1 second
- Use visual weight, not just size

---

## 🌙 Color Palette

### Base Colors (Dark Theme)

```css
/* Backgrounds - From darkest to lightest */
--bg-primary: #0A0A0A;          /* App background */
--bg-secondary: #141414;        /* Card backgrounds */
--bg-tertiary: #1E1E1E;         /* Hover states */
--bg-elevated: #252525;         /* Modals, popovers */

/* Surfaces */
--surface: #1A1A1A;             /* Main content areas */
--surface-hover: #222222;       /* Interactive surfaces */
--surface-active: #2A2A2A;      /* Active/selected states */

/* Borders */
--border-subtle: #2A2A2A;       /* Dividers, card borders */
--border-default: #3A3A3A;      /* Input borders */
--border-emphasis: #4A4A4A;     /* Focused borders */
```

### Text Colors

```css
/* Text - From most to least prominent */
--text-primary: #FFFFFF;        /* Headlines, primary content */
--text-secondary: #A0A0A0;      /* Body text, descriptions */
--text-tertiary: #6B6B6B;       /* Subtle text, metadata */
--text-disabled: #4A4A4A;       /* Disabled states */
--text-placeholder: #555555;    /* Input placeholders */
```

### Accent Colors (Semantic)

```css
/* Brand */
--accent-primary: #6366F1;      /* Primary actions, links */
--accent-primary-hover: #4F46E5;
--accent-primary-active: #4338CA;

/* Status Colors */
--success: #10B981;             /* Success states, completed tasks */
--success-bg: rgba(16, 185, 129, 0.1);

--warning: #F59E0B;             /* Warnings, pending items */
--warning-bg: rgba(245, 158, 11, 0.1);

--error: #EF4444;               /* Errors, critical actions */
--error-bg: rgba(239, 68, 68, 0.1);

--info: #3B82F6;                /* Info, references */
--info-bg: rgba(59, 130, 246, 0.1);

/* Category Colors (Muted for dark mode) */
--category-work: #8B5CF6;       /* Purple */
--category-work-bg: rgba(139, 92, 246, 0.12);

--category-personal: #10B981;   /* Green */
--category-personal-bg: rgba(16, 185, 129, 0.12);

--category-reference: #3B82F6;  /* Blue */
--category-reference-bg: rgba(59, 130, 246, 0.12);

--category-idea: #F59E0B;       /* Amber */
--category-idea-bg: rgba(245, 158, 11, 0.12);

--category-other: #6B7280;      /* Gray */
--category-other-bg: rgba(107, 114, 128, 0.12);
```

### Priority Colors

```css
--priority-none: #6B7280;       /* No priority */
--priority-low: #3B82F6;        /* Low priority */
--priority-medium: #F59E0B;     /* Medium priority */
--priority-high: #EF4444;       /* High priority */
```

---

## 📝 Typography

### Font Stack

```css
--font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI',
             'Roboto', 'Helvetica Neue', sans-serif;

--font-mono: 'JetBrains Mono', 'Fira Code', 'Menlo', 'Monaco',
             'Courier New', monospace;
```

### Type Scale

```css
/* Display - Rarely used */
--text-display: 48px / 56px;    /* Hero sections */
font-weight: 700;
letter-spacing: -0.02em;

/* Headings */
--text-2xl: 30px / 38px;        /* Page titles */
font-weight: 700;
letter-spacing: -0.01em;

--text-xl: 24px / 32px;         /* Section titles */
font-weight: 600;
letter-spacing: -0.01em;

--text-lg: 18px / 28px;         /* Card titles */
font-weight: 600;
letter-spacing: -0.005em;

/* Body */
--text-base: 15px / 24px;       /* Body text, most UI */
font-weight: 400;
letter-spacing: 0;

--text-sm: 13px / 20px;         /* Secondary text */
font-weight: 400;
letter-spacing: 0;

--text-xs: 11px / 16px;         /* Metadata, captions */
font-weight: 500;
letter-spacing: 0.01em;
text-transform: uppercase;      /* Optional for labels */
```

### Font Weights

```css
--font-regular: 400;            /* Body text */
--font-medium: 500;             /* Emphasis, buttons */
--font-semibold: 600;           /* Headings, labels */
--font-bold: 700;               /* Strong emphasis */
```

---

## 📏 Spacing System

**Based on 4px grid** (like Linear)

```css
--space-1: 4px;     /* Tight spacing */
--space-2: 8px;     /* Small gaps */
--space-3: 12px;    /* Default gap */
--space-4: 16px;    /* Medium gap */
--space-5: 20px;    /* Large gap */
--space-6: 24px;    /* Section spacing */
--space-8: 32px;    /* Large sections */
--space-10: 40px;   /* Page margins */
--space-12: 48px;   /* Major sections */
--space-16: 64px;   /* Hero spacing */
```

### Common Patterns

```css
/* Cards */
padding: var(--space-6);        /* 24px all sides */

/* Lists */
gap: var(--space-3);            /* 12px between items */

/* Forms */
gap: var(--space-4);            /* 16px between fields */

/* Sections */
margin-bottom: var(--space-8);  /* 32px between sections */

/* Page Container */
padding: var(--space-6) var(--space-10);  /* 24px top/bottom, 40px sides */
```

---

## 🧩 Component Patterns

### Buttons

#### Primary Button
```css
background: var(--accent-primary);
color: #FFFFFF;
padding: 10px 16px;
border-radius: 8px;
font-size: 14px;
font-weight: 500;
transition: all 150ms ease;

hover {
  background: var(--accent-primary-hover);
  transform: translateY(-1px);
}

active {
  transform: translateY(0);
}
```

#### Secondary Button
```css
background: var(--bg-tertiary);
color: var(--text-primary);
border: 1px solid var(--border-default);

hover {
  background: var(--bg-elevated);
  border-color: var(--border-emphasis);
}
```

#### Ghost Button (for toolbars)
```css
background: transparent;
color: var(--text-secondary);

hover {
  background: var(--bg-tertiary);
  color: var(--text-primary);
}
```

#### Danger Button
```css
background: var(--error);
color: #FFFFFF;

hover {
  background: #DC2626;
}
```

### Cards

```css
background: var(--bg-secondary);
border: 1px solid var(--border-subtle);
border-radius: 12px;
padding: var(--space-6);
transition: all 200ms ease;

hover {
  border-color: var(--border-default);
  transform: translateY(-2px);
  box-shadow: 0 8px 16px rgba(0, 0, 0, 0.4);
}
```

### Badges

#### Status Badge
```css
padding: 4px 8px;
border-radius: 6px;
font-size: 11px;
font-weight: 600;
text-transform: uppercase;
letter-spacing: 0.5px;

/* Variants */
.badge-success {
  background: var(--success-bg);
  color: var(--success);
}

.badge-pending {
  background: var(--warning-bg);
  color: var(--warning);
}

.badge-error {
  background: var(--error-bg);
  color: var(--error);
}
```

#### Category Badge (Subtle)
```css
padding: 6px 10px;
border-radius: 6px;
font-size: 12px;
font-weight: 500;
background: var(--category-work-bg);
color: var(--category-work);
border: 1px solid transparent;

hover {
  border-color: var(--category-work);
}
```

### Inputs

```css
background: var(--bg-primary);
border: 1px solid var(--border-default);
border-radius: 8px;
padding: 10px 12px;
color: var(--text-primary);
font-size: 14px;
transition: all 150ms ease;

placeholder {
  color: var(--text-placeholder);
}

focus {
  outline: none;
  border-color: var(--accent-primary);
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.1);
}

disabled {
  background: var(--bg-tertiary);
  color: var(--text-disabled);
  cursor: not-allowed;
}
```

### Modals/Dialogs

```css
background: var(--bg-elevated);
border: 1px solid var(--border-emphasis);
border-radius: 16px;
box-shadow: 0 24px 48px rgba(0, 0, 0, 0.6);
max-width: 600px;
width: 90vw;

/* Backdrop */
backdrop {
  background: rgba(0, 0, 0, 0.7);
  backdrop-filter: blur(4px);
}
```

---

## 🎭 Interaction Patterns

### Hover States

```css
/* Subtle hover for interactive elements */
transition: all 150ms ease-out;

hover {
  background: var(--surface-hover);
}

/* Cards get lift */
.card:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 16px rgba(0, 0, 0, 0.4);
}

/* Buttons get slight lift */
.button:hover {
  transform: translateY(-1px);
}
```

### Active/Selected States

```css
/* Selected items */
.selected {
  background: var(--surface-active);
  border-color: var(--accent-primary);
  position: relative;
}

.selected::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--accent-primary);
  border-radius: 0 2px 2px 0;
}
```

### Loading States

```css
/* Skeleton loader */
.skeleton {
  background: linear-gradient(
    90deg,
    var(--bg-tertiary) 0%,
    var(--bg-elevated) 50%,
    var(--bg-tertiary) 100%
  );
  background-size: 200% 100%;
  animation: loading 1.5s ease-in-out infinite;
}

@keyframes loading {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

/* Spinner */
.spinner {
  border: 2px solid var(--border-subtle);
  border-top-color: var(--accent-primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
```

### Focus States

```css
/* Keyboard focus (accessible) */
*:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

/* Button focus */
button:focus-visible {
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.2);
}
```

---

## 📐 Layout Patterns

### Page Layout

```css
/* Main app container */
.app {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: var(--bg-primary);
  color: var(--text-primary);
}

/* Header (fixed) */
.header {
  height: 64px;
  padding: 0 var(--space-6);
  background: var(--bg-secondary);
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

/* Main content (scrollable) */
.main {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-6);
}

/* Sidebar (if needed) */
.sidebar {
  width: 280px;
  background: var(--bg-secondary);
  border-right: 1px solid var(--border-subtle);
  padding: var(--space-6);
}
```

### Grid Layouts

```css
/* Two-column split */
.two-column {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-6);
}

/* Three-column dashboard */
.three-column {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--space-6);
}

/* Responsive breakpoints */
@media (max-width: 1024px) {
  .two-column,
  .three-column {
    grid-template-columns: 1fr;
  }
}
```

### List Layouts

```css
/* Vertical list with separators */
.list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.list-item {
  padding: var(--space-4);
  border-radius: 8px;
  border: 1px solid var(--border-subtle);
  transition: all 150ms ease;
}

.list-item:hover {
  background: var(--surface-hover);
  border-color: var(--border-default);
}

/* Compact list (tighter spacing) */
.list-compact {
  gap: var(--space-2);
}

.list-compact .list-item {
  padding: var(--space-3);
}
```

---

## 🎯 Specific Component Designs

### Screenshot Card

```css
.screenshot-card {
  background: var(--bg-secondary);
  border: 1px solid var(--border-subtle);
  border-radius: 12px;
  padding: var(--space-4);
  display: flex;
  gap: var(--space-4);
  transition: all 200ms ease;
}

.screenshot-card:hover {
  border-color: var(--border-default);
  transform: translateY(-2px);
}

/* Thumbnail */
.screenshot-thumbnail {
  width: 80px;
  height: 80px;
  border-radius: 8px;
  overflow: hidden;
  flex-shrink: 0;
  background: var(--bg-primary);
  border: 1px solid var(--border-subtle);
}

/* Content */
.screenshot-content {
  flex: 1;
  min-width: 0; /* Allow text truncation */
}

.screenshot-filename {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: var(--space-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.screenshot-metadata {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  font-size: 13px;
  color: var(--text-tertiary);
}

/* Actions */
.screenshot-actions {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}
```

### Task Item

```css
.task-item {
  display: flex;
  gap: var(--space-3);
  padding: var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: 10px;
  transition: all 150ms ease;
}

.task-item:hover {
  background: var(--surface-hover);
}

/* Checkbox */
.task-checkbox {
  width: 20px;
  height: 20px;
  border: 2px solid var(--border-emphasis);
  border-radius: 6px;
  flex-shrink: 0;
  cursor: pointer;
  transition: all 150ms ease;
  display: flex;
  align-items: center;
  justify-content: center;
}

.task-checkbox:hover {
  border-color: var(--accent-primary);
}

.task-checkbox.checked {
  background: var(--success);
  border-color: var(--success);
}

/* Content */
.task-content {
  flex: 1;
  min-width: 0;
}

.task-title {
  font-size: 15px;
  font-weight: 500;
  color: var(--text-primary);
  margin-bottom: var(--space-1);
}

.task-title.completed {
  color: var(--text-tertiary);
  text-decoration: line-through;
}

.task-description {
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.5;
}

/* Metadata row */
.task-meta {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  margin-top: var(--space-2);
  flex-wrap: wrap;
}

.task-ai-badge {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--text-tertiary);
}
```

### Settings Modal

```css
.settings-modal {
  background: var(--bg-elevated);
  border: 1px solid var(--border-emphasis);
  border-radius: 16px;
  max-width: 640px;
  width: 90vw;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 24px 48px rgba(0, 0, 0, 0.6);
}

/* Header */
.settings-header {
  padding: var(--space-6);
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.settings-title {
  font-size: 20px;
  font-weight: 600;
  color: var(--text-primary);
}

/* Content */
.settings-content {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-6);
}

.settings-section {
  margin-bottom: var(--space-8);
}

.settings-section-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: var(--space-4);
}

/* Footer */
.settings-footer {
  padding: var(--space-4) var(--space-6);
  border-top: 1px solid var(--border-subtle);
  display: flex;
  justify-content: flex-end;
  gap: var(--space-3);
}
```

### Empty States

```css
.empty-state {
  text-align: center;
  padding: var(--space-12) var(--space-6);
  color: var(--text-tertiary);
}

.empty-icon {
  font-size: 48px;
  margin-bottom: var(--space-4);
  opacity: 0.5;
}

.empty-title {
  font-size: 18px;
  font-weight: 600;
  color: var(--text-secondary);
  margin-bottom: var(--space-2);
}

.empty-description {
  font-size: 14px;
  color: var(--text-tertiary);
  max-width: 400px;
  margin: 0 auto;
  line-height: 1.6;
}

.empty-action {
  margin-top: var(--space-6);
}
```

---

## ✨ Micro-Interactions

### Success Feedback

```css
@keyframes success-pulse {
  0%, 100% {
    box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.4);
  }
  50% {
    box-shadow: 0 0 0 8px rgba(16, 185, 129, 0);
  }
}

.success-feedback {
  animation: success-pulse 0.6s ease-out;
}
```

### Delete Animation

```css
@keyframes fade-out-scale {
  to {
    opacity: 0;
    transform: scale(0.95);
  }
}

.deleting {
  animation: fade-out-scale 0.3s ease-out forwards;
}
```

### Slide In (for notifications)

```css
@keyframes slide-in-right {
  from {
    transform: translateX(100%);
    opacity: 0;
  }
  to {
    transform: translateX(0);
    opacity: 1;
  }
}

.notification {
  animation: slide-in-right 0.3s ease-out;
}
```

---

## 🎨 Icon System

### Icon Sizes

```css
--icon-xs: 12px;    /* Inline with text */
--icon-sm: 16px;    /* Buttons, badges */
--icon-md: 20px;    /* Default */
--icon-lg: 24px;    /* Headers */
--icon-xl: 32px;    /* Hero sections */
```

### Icon Usage

- Use **outline style** for most icons (cleaner in dark mode)
- Use **solid style** for active/selected states
- Always pair with accessible labels
- Maintain consistent visual weight

**Recommended Icon Sets**:
- Heroicons (used by Tailwind)
- Lucide Icons
- Phosphor Icons

---

## 📱 Responsive Design

### Breakpoints

```css
--breakpoint-sm: 640px;   /* Mobile */
--breakpoint-md: 768px;   /* Tablet */
--breakpoint-lg: 1024px;  /* Desktop */
--breakpoint-xl: 1280px;  /* Large desktop */
```

### Mobile Considerations

```css
@media (max-width: 768px) {
  /* Increase touch targets */
  button {
    min-height: 44px;
    min-width: 44px;
  }

  /* Stack layouts */
  .two-column {
    grid-template-columns: 1fr;
  }

  /* Reduce padding */
  .main {
    padding: var(--space-4);
  }

  /* Full-width modals */
  .modal {
    width: 100vw;
    height: 100vh;
    border-radius: 0;
  }
}
```

---

## ♿ Accessibility

### Focus Management

```css
/* Always show focus for keyboard users */
*:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

/* Skip link for keyboard users */
.skip-link {
  position: absolute;
  top: -40px;
  left: 0;
  padding: 8px;
  z-index: 100;
}

.skip-link:focus {
  top: 0;
}
```

### Color Contrast

- Text on dark backgrounds: **Minimum 7:1 contrast** (AAA)
- Interactive elements: **Minimum 4.5:1 contrast** (AA)
- Test with tools like [WebAIM Contrast Checker](https://webaim.org/resources/contrastchecker/)

### Screen Reader Support

```html
<!-- Use semantic HTML -->
<button aria-label="Process screenshot">
  <IconPlay />
</button>

<!-- Provide context for icons -->
<span aria-hidden="true">✨</span>
<span class="sr-only">AI generated</span>

<!-- Loading states -->
<div aria-busy="true" aria-live="polite">
  Processing...
</div>
```

---

## 📦 Implementation with Tailwind CSS

### Tailwind Config (tailwind.config.js)

```javascript
module.exports = {
  theme: {
    extend: {
      colors: {
        // Backgrounds
        'bg-primary': '#0A0A0A',
        'bg-secondary': '#141414',
        'bg-tertiary': '#1E1E1E',
        'bg-elevated': '#252525',

        // Surfaces
        'surface': '#1A1A1A',
        'surface-hover': '#222222',
        'surface-active': '#2A2A2A',

        // Borders
        'border-subtle': '#2A2A2A',
        'border-default': '#3A3A3A',
        'border-emphasis': '#4A4A4A',

        // Text
        'text-primary': '#FFFFFF',
        'text-secondary': '#A0A0A0',
        'text-tertiary': '#6B6B6B',
        'text-disabled': '#4A4A4A',

        // Accents
        'accent': {
          DEFAULT: '#6366F1',
          hover: '#4F46E5',
          active: '#4338CA',
        },

        // Categories
        'category': {
          work: '#8B5CF6',
          'work-bg': 'rgba(139, 92, 246, 0.12)',
          personal: '#10B981',
          'personal-bg': 'rgba(16, 185, 129, 0.12)',
          reference: '#3B82F6',
          'reference-bg': 'rgba(59, 130, 246, 0.12)',
          idea: '#F59E0B',
          'idea-bg': 'rgba(245, 158, 11, 0.12)',
          other: '#6B7280',
          'other-bg': 'rgba(107, 114, 128, 0.12)',
        }
      },

      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },

      spacing: {
        '18': '4.5rem',  // 72px
        '22': '5.5rem',  // 88px
      },

      borderRadius: {
        'xl': '12px',
        '2xl': '16px',
      },

      boxShadow: {
        'glow': '0 0 20px rgba(99, 102, 241, 0.3)',
        'card': '0 8px 16px rgba(0, 0, 0, 0.4)',
        'modal': '0 24px 48px rgba(0, 0, 0, 0.6)',
      },
    },
  },
}
```

---

## 🎬 Animation Guidelines

### Duration

```css
--duration-instant: 100ms;   /* Feedback */
--duration-fast: 150ms;      /* Hover states */
--duration-normal: 200ms;    /* Default transitions */
--duration-slow: 300ms;      /* Complex animations */
--duration-slower: 500ms;    /* Enter/exit */
```

### Easing

```css
--ease-in: cubic-bezier(0.4, 0, 1, 1);
--ease-out: cubic-bezier(0, 0, 0.2, 1);     /* Use this most */
--ease-in-out: cubic-bezier(0.4, 0, 0.2, 1);
--ease-bounce: cubic-bezier(0.68, -0.55, 0.265, 1.55);
```

### Best Practices

- **Use transforms over position** (better performance)
- **Keep animations under 300ms** (feels instant)
- **Animate opacity and transform together** for smooth effects
- **Respect prefers-reduced-motion** media query

```css
@media (prefers-reduced-motion: reduce) {
  * {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

---

## 📚 Component Examples

### Quick Reference

```html
<!-- Primary Button -->
<button class="px-4 py-2.5 bg-accent hover:bg-accent-hover text-white
               rounded-lg font-medium transition-all duration-150
               hover:-translate-y-0.5">
  Process
</button>

<!-- Card -->
<div class="bg-bg-secondary border border-border-subtle rounded-xl
            p-6 hover:border-border-default hover:-translate-y-0.5
            transition-all duration-200 hover:shadow-card">
  Card content
</div>

<!-- Badge -->
<span class="px-2 py-1 bg-category-work-bg text-category-work
             rounded-md text-xs font-semibold uppercase tracking-wide">
  Work
</span>

<!-- Input -->
<input class="w-full px-3 py-2.5 bg-bg-primary border border-border-default
              rounded-lg text-text-primary placeholder:text-text-placeholder
              focus:outline-none focus:border-accent focus:ring-2
              focus:ring-accent/20 transition-all" />
```

---

## 🎯 Design Checklist

Before shipping any UI component, verify:

- [ ] Uses correct color tokens (no hardcoded colors)
- [ ] Follows spacing system (4px grid)
- [ ] Has hover state (if interactive)
- [ ] Has focus state (keyboard accessible)
- [ ] Has loading state (if async)
- [ ] Has error state (if can fail)
- [ ] Tested in dark mode
- [ ] Tested on mobile
- [ ] Meets contrast requirements (4.5:1 minimum)
- [ ] Has proper aria labels
- [ ] Animations are smooth (60fps)
- [ ] Respects reduced motion preference

---

## 🔗 Inspiration Sources

This design system draws inspiration from:

- **Linear** - Clean, purpose-driven design
- **Raycast** - Speed and clarity
- **Arc Browser** - Bold use of dark mode
- **GitHub** - Professional, accessible
- **Vercel** - Minimalist aesthetic
- **Notion** - Information hierarchy

---

## 📖 Further Reading

- [Refactoring UI](https://refactoringui.com/) - Design tips
- [Linear's Design System](https://linear.app/method) - Philosophy
- [Radix UI](https://www.radix-ui.com/) - Accessible components
- [Tailwind UI](https://tailwindui.com/) - Component patterns

---

**Remember**: Good design is invisible. Users shouldn't notice the UI - they should just get their work done faster.

---

_Last updated: 2025-10-10 | Version 1.0_
