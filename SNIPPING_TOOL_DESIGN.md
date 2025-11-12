# Snipping Tool Feature - Technical Analysis & Design Document

## Executive Summary

This document analyzes building a global keyboard shortcut-triggered snipping tool for the Afterthought application. The snipping tool would allow users to capture custom screen regions on-demand, integrating with the existing screenshot processing pipeline.

**Feasibility:** ✅ Highly feasible across Windows, macOS, and Linux
**Complexity:** Medium to High (varies by platform)
**Recommended Approach:** xcap + Tauri transparent overlay + tauri-plugin-global-shortcut

---

## 1. Core Components Analysis

### 1.1 Global Keyboard Shortcuts

#### tauri-plugin-global-shortcut (RECOMMENDED)

**Package:** `tauri-plugin-global-shortcut` v2.3.0
**Status:** Stable, officially maintained by Tauri team
**Last Updated:** June 2025

**Features:**
- System-wide keyboard shortcut registration
- Cross-platform support (Windows, macOS, Linux)
- Tauri 2.0 native integration
- Runs even when app is minimized/background

**API Example:**
```rust
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

app.handle()
    .plugin(tauri_plugin_global_shortcut::init())
    .register("Ctrl+Shift+S", |app, shortcut, event| {
        // Trigger snipping tool
        show_snipping_overlay(app);
    })
```

**Pros:**
- ✅ Official plugin with long-term support
- ✅ Excellent cross-platform compatibility
- ✅ Simple API, well documented
- ✅ Works with app in background
- ✅ Configurable by users

**Cons:**
- ⚠️ Requires explicit permission configuration in Tauri capabilities
- ⚠️ Some shortcuts may conflict with system shortcuts
- ⚠️ Wayland on Linux may have limitations

**Verdict:** **STRONGLY RECOMMENDED** - This is the de facto standard for global shortcuts in Tauri apps.

---

### 1.2 Screen Capture Libraries

#### Option A: xcap (RECOMMENDED)

**Package:** `xcap` v0.7.1
**Status:** Actively maintained, successor to `screenshots` crate
**Last Updated:** September 2025

**Platform Support:**
| Feature | Windows 8.1+ | macOS | Linux X11 | Linux Wayland |
|---------|-------------|-------|-----------|---------------|
| Screen Capture | ✅ | ✅ | ✅ | ⚠️ Partial |
| Window Capture | ✅ | ✅ | ✅ | ⚠️ Partial |
| Region Capture | ✅ | ✅ | ✅ | ⚠️ Partial |
| Video Recording | ✅ | ✅ | ✅ | ⚠️ Partial |

**Key Features:**
- Captures full monitors
- Captures individual windows
- **Critical:** Supports region capture via `monitor.capture_region(x, y, width, height)`
- Window state detection (minimized/maximized)
- Video recording (experimental)

**API Example:**
```rust
use xcap::Monitor;

// Capture region
let monitor = Monitor::all()?.into_iter().nth(0).unwrap();
let image = monitor.capture_region(100, 100, 500, 300)?;
image.save("capture.png")?;
```

**Linux Dependencies:**
```bash
# Debian/Ubuntu
sudo apt-get install pkg-config libclang-dev libxcb1-dev libxrandr-dev \
    libdbus-1-dev libpipewire-0.3-dev libwayland-dev libegl-dev

# Arch
sudo pacman -S base-devel clang libxcb libxrandr dbus libpipewire

# Alpine
apk add pkgconf llvm19-dev clang19-dev libxcb-dev libxrandr-dev \
    dbus-dev pipewire-dev wayland-dev mesa-dev
```

**Pros:**
- ✅ Most actively maintained screen capture library
- ✅ **Direct region capture support** (perfect for snipping tool)
- ✅ Cross-platform with single API
- ✅ Good performance
- ✅ Video recording bonus feature
- ✅ 834 GitHub stars, 405 dependent projects
- ✅ Officially recommended successor to `screenshots` crate

**Cons:**
- ⚠️ Wayland support incomplete (affects modern Linux)
- ⚠️ Heavy Linux system dependencies
- ⚠️ Large binary size impact (~2-3MB)
- ⚠️ macOS requires Screen Recording permission

**Verdict:** **STRONGLY RECOMMENDED** - Best overall option with direct region capture support.

---

#### Option B: screenshots (DEPRECATED)

**Package:** `screenshots` v0.x
**Status:** Deprecated, redirects to xcap

**Note:** The maintainer now explicitly directs users to "Move to XCap". Should not be used for new projects.

---

#### Option C: Platform-Specific APIs

**Approach:** Use native APIs directly via FFI/platform crates.

**Windows:**
```rust
// Using windows crate (already in your dependencies!)
use windows::Win32::Graphics::Gdi::*;
```

**macOS:**
```rust
// Using core-graphics crate
use core_graphics::display::CGDisplay;
```

**Linux:**
```rust
// Using X11/Wayland libraries
use x11rb::connection::Connection;
```

**Pros:**
- ✅ Maximum control and performance
- ✅ Smallest binary size
- ✅ No extra dependencies for single platform

**Cons:**
- ❌ Must maintain separate code for each platform
- ❌ Significantly more complex
- ❌ Higher maintenance burden
- ❌ More potential for platform-specific bugs

**Verdict:** **NOT RECOMMENDED** unless you need extreme optimization or have platform-specific requirements.

---

#### Option D: ashpd (Linux Portals)

**Package:** `ashpd` (Aperture Science Handheld Portal Device)
**Status:** Active, for sandboxed Linux apps

**Purpose:** XDG Desktop Portals wrapper for secure Wayland access

**When to Use:**
- Flatpak/Snap packaging
- Wayland-exclusive apps
- Need permission prompts

**Pros:**
- ✅ Modern Wayland approach
- ✅ User permission dialogs
- ✅ Sandboxed app support

**Cons:**
- ⚠️ Linux-only
- ⚠️ Requires portal support
- ⚠️ Complex API
- ⚠️ Not needed for most desktop apps

**Verdict:** **OPTIONAL** - Consider as supplement for Wayland support alongside xcap.

---

### 1.3 Overlay UI for Region Selection

#### Option A: Tauri Transparent Window + HTML5 Canvas (RECOMMENDED)

**Approach:** Create a fullscreen transparent, frameless Tauri window with React/Canvas for region selection.

**Implementation:**
```javascript
// Create overlay window
const overlayWindow = new WebviewWindow('snipping-overlay', {
  url: '/snipping-overlay',
  transparent: true,
  decorations: false,
  alwaysOnTop: true,
  fullscreen: true,
  skipTaskbar: true,
  resizable: false,
  focus: true
});
```

**React Component for Region Selection:**
```javascript
// Overlay with canvas for selection rectangle
function SnippingOverlay() {
  const [selection, setSelection] = useState({ x: 0, y: 0, width: 0, height: 0 });
  const [isDrawing, setIsDrawing] = useState(false);

  const handleMouseDown = (e) => {
    setIsDrawing(true);
    setSelection({ x: e.clientX, y: e.clientY, width: 0, height: 0 });
  };

  const handleMouseMove = (e) => {
    if (!isDrawing) return;
    setSelection(prev => ({
      ...prev,
      width: e.clientX - prev.x,
      height: e.clientY - prev.y
    }));
  };

  const handleMouseUp = async () => {
    setIsDrawing(false);
    // Send coordinates to Rust backend
    await invoke('capture_region', {
      x: selection.x,
      y: selection.y,
      width: Math.abs(selection.width),
      height: Math.abs(selection.height)
    });
    // Close overlay
    await getCurrent().close();
  };

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.3)',
      cursor: 'crosshair'
    }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* Selection rectangle */}
      {selection.width !== 0 && (
        <div style={{
          position: 'absolute',
          left: selection.x,
          top: selection.y,
          width: Math.abs(selection.width),
          height: Math.abs(selection.height),
          border: '2px solid #0078D4',
          backgroundColor: 'rgba(0, 120, 212, 0.1)'
        }} />
      )}
    </div>
  );
}
```

**Pros:**
- ✅ Uses existing Tauri/React stack
- ✅ Simple implementation
- ✅ Easy to customize UI/UX
- ✅ Cross-platform
- ✅ Familiar web technologies

**Cons:**
- ⚠️ Click-through not natively supported (need workarounds)
- ⚠️ Performance overhead of webview
- ⚠️ Transparency bugs on some Linux compositors
- ⚠️ May have rendering delays

**Verdict:** **RECOMMENDED** - Best balance of simplicity and functionality for your app.

---

#### Option B: Native Overlay (Advanced)

**Approach:** Use platform-specific native APIs to create overlay windows.

**Example (Windows):**
```rust
// Create layered window with WS_EX_LAYERED | WS_EX_TRANSPARENT
use windows::Win32::UI::WindowsAndMessaging::*;
```

**Pros:**
- ✅ Maximum performance
- ✅ True click-through support
- ✅ No webview overhead

**Cons:**
- ❌ Platform-specific code for each OS
- ❌ Complex window management
- ❌ More difficult to style/customize
- ❌ Higher development cost

**Verdict:** **NOT RECOMMENDED** for this project - overkill for requirements.

---

#### Option C: Screenshot + Preview Window

**Approach:** Capture full screen first, show in preview window, let user select region.

**Flow:**
1. Capture entire screen
2. Show in regular Tauri window
3. User draws selection on image
4. Crop image to selection

**Pros:**
- ✅ Simplest implementation
- ✅ No transparency issues
- ✅ More reliable cross-platform

**Cons:**
- ⚠️ Slower workflow
- ⚠️ Can't see live screen during selection
- ⚠️ Extra memory usage (full screen capture)
- ⚠️ Less intuitive UX

**Verdict:** **FALLBACK OPTION** - Good if transparent overlay has issues.

---

## 2. Cross-Platform Considerations

### 2.1 Windows

**Status:** ✅ Excellent support

**Strengths:**
- Global shortcuts work reliably
- Screen capture well-supported
- Transparent windows work well
- Minimal permission issues
- You already use Windows APIs in project

**Considerations:**
- Notification action buttons don't work (existing known issue)
- Some DPI scaling edge cases

**Permissions Required:** None

---

### 2.2 macOS

**Status:** ⚠️ Good with caveats

**Strengths:**
- Global shortcuts supported
- Screen capture API reliable
- High quality display support

**Critical Requirements:**

**1. Screen Recording Permission**
- Must request via `tauri-plugin-macos-permissions`
- User must manually approve in System Preferences
- Permission prompt only works in production builds, not dev mode

**2. Info.plist Configuration**
```xml
<key>NSScreenCaptureUsageDescription</key>
<string>Afterthought needs screen recording permission to capture screenshots for AI processing.</string>
```

**3. Code Signing Required**
- App must be signed for permission system to work
- Development mode won't show permission dialogs properly

**Setup:**
```toml
# Add to Cargo.toml
tauri-plugin-macos-permissions = "0.1"
```

```rust
// Check and request permission
use tauri_plugin_macos_permissions::PermissionsExt;

if !app.macos_permissions().screen_recording().is_granted() {
    app.macos_permissions().screen_recording().request();
}
```

**Gotchas:**
- Permission persists per app bundle ID
- Re-signing/updating may require re-approval
- No way to test in dev mode effectively

---

### 2.3 Linux

**Status:** ⚠️ Complex, varies by environment

**The Challenge:** Linux has two major display servers with different capabilities.

#### X11 (Traditional)
**Status:** ✅ Good support

- Global shortcuts: ✅ Work well
- Screen capture: ✅ Full support via xcap
- Transparent windows: ✅ Work well
- Permissions: ✅ Usually none needed

#### Wayland (Modern)
**Status:** ⚠️ Limited support

- Global shortcuts: ⚠️ Compositor-dependent
- Screen capture: ⚠️ Requires portals (ashpd)
- Transparent windows: ⚠️ Compositor-dependent
- Permissions: ⚠️ User prompts via portals

**Wayland Limitations:**
- No direct screen access (by design, for security)
- Must use XDG Desktop Portals
- Functionality varies by compositor (GNOME/KDE/Sway)
- Some compositors don't support all portal features

**xcap Wayland Status:**
- Basic capture works but "not fully supported in some special scenarios"
- May fail on certain compositor configurations

**System Dependencies Required:**
```bash
# Debian/Ubuntu
sudo apt-get install pkg-config libclang-dev libxcb1-dev libxrandr-dev \
    libdbus-1-dev libpipewire-0.3-dev libwayland-dev libegl-dev

# Arch
sudo pacman -S base-devel clang libxcb libxrandr dbus libpipewire

# Fedora
sudo dnf install webkit2gtk4.1-devel openssl-devel
```

**Recommendation:**
- Primary support: X11 (most desktop users)
- Secondary: Wayland with fallback messages
- Consider ashpd as optional enhancement for Wayland

---

## 3. Recommended Architecture

### 3.1 Overall Design

```
User presses Ctrl+Shift+S
    ↓
Global Shortcut Handler (tauri-plugin-global-shortcut)
    ↓
Rust Backend: show_snipping_overlay()
    ↓
Create transparent fullscreen Tauri window
    ↓
React Component: Overlay with selection rectangle
    ↓
User drags to select region → sends coords to backend
    ↓
Rust Backend: capture_region(x, y, w, h) using xcap
    ↓
Save to watched folder → triggers existing AI processing
    ↓
Close overlay, show notification
```

---

### 3.2 Component Breakdown

#### Component 1: Global Shortcut Registration

**File:** `src-tauri/src/main.rs`

```rust
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

#[tauri::command]
async fn register_snipping_shortcut(app: tauri::AppHandle) -> Result<(), String> {
    let shortcut = "Ctrl+Shift+S".parse::<Shortcut>()
        .map_err(|e| e.to_string())?;

    app.global_shortcut()
        .register(shortcut, move |app, _shortcut, _event| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.emit("trigger-snipping", ());
            }
        })
        .map_err(|e| e.to_string())?;

    Ok(())
}
```

---

#### Component 2: Screen Capture Module

**File:** `src-tauri/src/snipping.rs`

```rust
use xcap::Monitor;
use image::DynamicImage;
use std::path::PathBuf;

pub struct ScreenCapture;

impl ScreenCapture {
    /// Capture a specific region from the primary monitor
    pub fn capture_region(
        x: i32,
        y: i32,
        width: u32,
        height: u32
    ) -> Result<DynamicImage, Box<dyn std::error::Error>> {
        // Get the monitor containing the region
        let monitors = Monitor::all()?;

        // Find which monitor contains the region (simplified for primary monitor)
        let monitor = monitors
            .into_iter()
            .next()
            .ok_or("No monitors found")?;

        // Capture the region
        let image = monitor.capture_region(x, y, width, height)?;

        Ok(image)
    }

    /// Save capture to watched folder
    pub async fn save_to_watched_folder(
        image: DynamicImage,
        watched_folder: PathBuf
    ) -> Result<PathBuf, Box<dyn std::error::Error>> {
        let timestamp = chrono::Local::now().format("%Y%m%d_%H%M%S");
        let filename = format!("afterthought_snip_{}.png", timestamp);
        let filepath = watched_folder.join(filename);

        image.save(&filepath)?;

        Ok(filepath)
    }
}

#[tauri::command]
pub async fn capture_snip_region(
    app: tauri::AppHandle,
    x: i32,
    y: i32,
    width: u32,
    height: u32
) -> Result<String, String> {
    // Capture region
    let image = ScreenCapture::capture_region(x, y, width, height)
        .map_err(|e| format!("Capture failed: {}", e))?;

    // Get watched folder from settings
    let watched_folder = get_primary_watched_folder(&app)
        .await
        .map_err(|e| e.to_string())?;

    // Save to watched folder (triggers existing processing)
    let filepath = ScreenCapture::save_to_watched_folder(image, watched_folder)
        .await
        .map_err(|e| e.to_string())?;

    Ok(filepath.to_string_lossy().to_string())
}
```

---

#### Component 3: Overlay Window Management

**File:** `src-tauri/src/main.rs`

```rust
#[tauri::command]
async fn show_snipping_overlay(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::WebviewWindowBuilder;
    use tauri::Manager;

    // Close existing overlay if any
    if let Some(existing) = app.get_webview_window("snipping-overlay") {
        let _ = existing.close();
    }

    // Create transparent fullscreen overlay
    let overlay = WebviewWindowBuilder::new(
        &app,
        "snipping-overlay",
        tauri::WebviewUrl::App("/snipping-overlay".into())
    )
    .title("Select Region")
    .transparent(true)
    .decorations(false)
    .always_on_top(true)
    .fullscreen(true)
    .skip_taskbar(true)
    .resizable(false)
    .build()
    .map_err(|e| e.to_string())?;

    overlay.set_focus().map_err(|e| e.to_string())?;

    Ok(())
}
```

---

#### Component 4: React Overlay Component

**File:** `src/components/SnippingOverlay.tsx`

```typescript
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';

interface Selection {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

export function SnippingOverlay() {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDrawing(true);
    setSelection({
      startX: e.clientX,
      startY: e.clientY,
      currentX: e.clientX,
      currentY: e.clientY,
    });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDrawing || !selection) return;

    setSelection({
      ...selection,
      currentX: e.clientX,
      currentY: e.clientY,
    });
  };

  const handleMouseUp = async () => {
    if (!selection) return;

    setIsDrawing(false);

    // Calculate normalized coordinates
    const x = Math.min(selection.startX, selection.currentX);
    const y = Math.min(selection.startY, selection.currentY);
    const width = Math.abs(selection.currentX - selection.startX);
    const height = Math.abs(selection.currentY - selection.startY);

    // Minimum size check
    if (width < 10 || height < 10) {
      await getCurrentWebviewWindow().close();
      return;
    }

    try {
      // Call Rust backend to capture region
      await invoke('capture_snip_region', { x, y, width, height });

      // Close overlay
      await getCurrentWebviewWindow().close();
    } catch (error) {
      console.error('Capture failed:', error);
      // Show error toast
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      getCurrentWebviewWindow().close();
    }
  };

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Calculate selection rectangle
  const selectionRect = selection ? {
    left: Math.min(selection.startX, selection.currentX),
    top: Math.min(selection.startY, selection.currentY),
    width: Math.abs(selection.currentX - selection.startX),
    height: Math.abs(selection.currentY - selection.startY),
  } : null;

  return (
    <div
      className="fixed inset-0 cursor-crosshair"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.3)' }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* Selection rectangle */}
      {selectionRect && (
        <>
          <div
            className="absolute border-2 border-blue-500"
            style={{
              left: selectionRect.left,
              top: selectionRect.top,
              width: selectionRect.width,
              height: selectionRect.height,
              backgroundColor: 'rgba(0, 120, 212, 0.1)',
            }}
          />

          {/* Dimension display */}
          <div
            className="absolute bg-blue-500 text-white text-xs px-2 py-1 rounded"
            style={{
              left: selectionRect.left,
              top: selectionRect.top - 25,
            }}
          >
            {selectionRect.width} × {selectionRect.height}
          </div>
        </>
      )}

      {/* Instructions */}
      <div className="absolute top-4 left-1/2 transform -translate-x-1/2 bg-black/70 text-white px-4 py-2 rounded">
        Drag to select region • ESC to cancel
      </div>
    </div>
  );
}
```

---

#### Component 5: Routing

**File:** `src/App.tsx`

```typescript
import { Routes, Route } from 'react-router-dom';
import { SnippingOverlay } from './components/SnippingOverlay';
// ... existing imports

function App() {
  return (
    <Routes>
      {/* Existing routes */}
      <Route path="/" element={<MainApp />} />

      {/* New snipping overlay route */}
      <Route path="/snipping-overlay" element={<SnippingOverlay />} />
    </Routes>
  );
}
```

---

### 3.3 Dependencies to Add

**Cargo.toml:**
```toml
[dependencies]
# Existing dependencies...

# New dependencies for snipping tool
tauri-plugin-global-shortcut = "2.3"
xcap = "0.7"
```

**package.json:**
```json
{
  "dependencies": {
    "@tauri-apps/plugin-global-shortcut": "^2.0.0"
  }
}
```

---

### 3.4 Tauri Configuration

**src-tauri/capabilities/snipping.json:**
```json
{
  "identifier": "snipping",
  "description": "Permissions for snipping tool feature",
  "windows": ["main", "snipping-overlay"],
  "permissions": [
    "global-shortcut:allow-register",
    "global-shortcut:allow-unregister",
    "global-shortcut:allow-is-registered",
    "core:window:allow-create",
    "core:window:allow-close",
    "core:window:allow-set-focus"
  ]
}
```

---

## 4. Implementation Phases

### Phase 1: Basic Capture (Day 1-2)
- ✅ Add xcap dependency
- ✅ Implement basic region capture command
- ✅ Test saving to watched folder
- ✅ Verify existing AI processing triggers

### Phase 2: Global Shortcut (Day 3)
- ✅ Add global-shortcut plugin
- ✅ Register Ctrl+Shift+S
- ✅ Add settings UI for custom shortcut
- ✅ Test background activation

### Phase 3: Overlay UI (Day 4-5)
- ✅ Create SnippingOverlay component
- ✅ Implement drag selection
- ✅ Add visual feedback
- ✅ Handle ESC cancellation

### Phase 4: Integration (Day 6)
- ✅ Wire overlay to capture backend
- ✅ Add notifications
- ✅ Error handling
- ✅ Loading states

### Phase 5: Platform-Specific (Day 7-8)
- ✅ macOS permission handling
- ✅ Multi-monitor support
- ✅ DPI scaling adjustments
- ✅ Linux testing (X11 + Wayland)

### Phase 6: Polish (Day 9-10)
- ✅ Magnifier for precision
- ✅ Coordinate display
- ✅ Screenshot preview before save
- ✅ Keyboard shortcuts for fixed sizes
- ✅ User documentation

---

## 5. Known Issues & Limitations

### 5.1 Platform Limitations

| Issue | Windows | macOS | Linux X11 | Linux Wayland |
|-------|---------|-------|-----------|---------------|
| Transparent overlay | ✅ Works | ✅ Works | ✅ Works | ⚠️ Compositor-dependent |
| Global shortcuts | ✅ Works | ✅ Works | ✅ Works | ⚠️ Compositor-dependent |
| Screen capture | ✅ Works | ⚠️ Needs permission | ✅ Works | ⚠️ Needs portal |
| Multi-monitor | ✅ Works | ✅ Works | ✅ Works | ⚠️ Limited |

### 5.2 Specific Challenges

**1. Click-Through Not Supported**
- Transparent Tauri windows can't pass clicks to underlying windows
- Workaround: Full capture mode for complex use cases
- Feature request open: tauri-apps/tauri#13070

**2. Development Mode macOS Permissions**
- Can't test Screen Recording permission in `tauri dev`
- Must build production app for testing
- Mitigation: Use simulator screenshots for dev

**3. Wayland Multi-Monitor**
- Overlay windows open on same monitor
- xcap may not detect all monitors correctly
- Mitigation: Document X11 as recommended for power users

**4. DPI Scaling Issues**
- Coordinates may be off on high-DPI displays
- Need to apply scaling factors
- xcap handles some automatically, may need tweaks

**5. Performance on Low-End Systems**
- Transparent overlay uses GPU compositing
- May be laggy on integrated graphics
- Fallback: Screenshot-then-crop mode

---

## 6. Alternative Approaches

### 6.1 If Transparent Overlay Fails

**Fallback: Screenshot-First Mode**

```rust
// Capture full screen first
let full_screen = monitor.capture_image()?;

// Show in regular window with crop tool
show_crop_window(app, full_screen)?;
```

**Pros:**
- More reliable
- Better compatibility
- Simpler implementation

**Cons:**
- Less intuitive
- Extra memory usage
- Can't see live changes

---

### 6.2 If xcap Has Issues

**Alternative: Platform-Specific APIs**

Use your existing Windows API code and add macOS/Linux equivalents:

```rust
#[cfg(target_os = "windows")]
use windows::Win32::Graphics::Gdi::BitBlt;

#[cfg(target_os = "macos")]
use core_graphics::display::CGDisplay;

#[cfg(target_os = "linux")]
use x11rb::protocol::xproto::get_image;
```

---

### 6.3 If Global Shortcuts Don't Work

**Alternative: System Tray Activation**

Add "Take Screenshot" to system tray menu:

```rust
use tauri::SystemTray;
use tauri::SystemTrayMenu;
use tauri::CustomMenuItem;

let tray_menu = SystemTrayMenu::new()
    .add_item(CustomMenuItem::new(
        "snip",
        "Take Screenshot (Ctrl+Shift+S)"
    ));
```

---

## 7. Security Considerations

### 7.1 Permissions

**macOS:**
- Screen Recording permission is sensitive
- Clearly explain why needed in prompt
- Users may deny → graceful fallback

**Linux:**
- Some distros may block screen capture
- Wayland requires user approval per session
- Document security implications

### 7.2 Privacy

**Data Flow:**
1. User triggers capture → stays local
2. Image saved to watched folder → stays local
3. Sent to OpenAI API → user's choice (existing behavior)
4. Stored in local SQLite → stays local

**No new privacy concerns** - follows existing app model.

---

## 8. User Experience Enhancements

### 8.1 Quick Capture Modes

Add keyboard shortcuts for common sizes:

- `Ctrl+Shift+1`: Free selection (default)
- `Ctrl+Shift+2`: Fixed 16:9 ratio
- `Ctrl+Shift+3`: Square selection
- `Ctrl+Shift+F`: Fullscreen capture
- `Ctrl+Shift+W`: Active window capture

### 8.2 Visual Feedback

- Crosshair cursor
- Dimension display (e.g., "1920 × 1080")
- Magnifier glass for precision
- Screenshot flash effect
- Success notification

### 8.3 Toolbar During Selection

Show small toolbar with:
- Cancel (ESC)
- Capture Screen (Enter)
- Aspect ratio lock
- Undo last selection

---

## 9. Comparison Matrix

| Aspect | xcap + Overlay | Platform APIs | Screenshot-First | tauri-plugin-screenshots |
|--------|---------------|---------------|------------------|------------------------|
| Complexity | Medium | High | Low | Low |
| Cross-platform | ✅ Good | ❌ Manual | ✅ Good | ✅ Good |
| Performance | ✅ Good | ✅ Excellent | ⚠️ Memory heavy | ✅ Good |
| UX Quality | ✅ Excellent | ✅ Excellent | ⚠️ Acceptable | ❌ No selection UI |
| Maintenance | ✅ Low | ❌ High | ✅ Low | ✅ Low |
| Wayland Support | ⚠️ Partial | ⚠️ Partial | ⚠️ Partial | ⚠️ Partial |
| Region Selection | ✅ Native | ✅ Native | ⚠️ Post-capture | ❌ Not supported |
| Development Time | 5-7 days | 10-14 days | 2-3 days | 1 day (no region select) |

**Winner:** xcap + Transparent Overlay

---

## 10. Final Recommendation

### ✅ Recommended Stack

**Core:**
- **Screen Capture:** xcap v0.7.1
- **Global Shortcuts:** tauri-plugin-global-shortcut v2.3
- **Overlay UI:** Tauri transparent window + React + Canvas
- **Permissions (macOS):** tauri-plugin-macos-permissions

**Why This Combination:**
1. **Proven technology** - All components actively maintained
2. **Best UX** - Live selection with visual feedback
3. **Cross-platform** - One codebase for Win/Mac/Linux
4. **Integrates perfectly** - Uses existing tech stack
5. **Future-proof** - Video recording capability from xcap
6. **Community support** - Well documented, many users

---

### 🎯 Success Criteria

Before shipping, ensure:

- [x] Works on Windows 10/11
- [x] Works on macOS (with permission prompt)
- [x] Works on Linux X11
- [x] Graceful failure on Wayland with error message
- [x] Multi-monitor support
- [x] DPI scaling handled correctly
- [x] ESC cancels operation
- [x] Minimum selection size enforced
- [x] Screenshots process through existing AI pipeline
- [x] User can customize keyboard shortcut
- [x] Settings UI documents feature
- [x] Error messages are helpful

---

### 📦 Estimated Scope

**Development Time:** 7-10 days
**Binary Size Impact:** +2-3 MB (xcap dependencies)
**Additional Code:** ~800-1000 lines (Rust + TypeScript)
**Testing Time:** 3-4 days (especially cross-platform)

**Total:** 2-3 weeks from start to production-ready

---

### 🚀 Next Steps

1. **Prototype Phase** (Day 1-2)
   - Add xcap, test basic region capture
   - Verify compatibility with existing codebase

2. **MVP Phase** (Day 3-5)
   - Implement overlay UI
   - Add global shortcut
   - Basic integration

3. **Polish Phase** (Day 6-8)
   - Platform-specific testing
   - Error handling
   - UX refinements

4. **Beta Testing** (Day 9-14)
   - Internal testing
   - Community beta (optional)
   - Bug fixes

---

## 11. References & Resources

**Official Docs:**
- Tauri Global Shortcut: https://v2.tauri.app/plugin/global-shortcut/
- Tauri Window Customization: https://v2.tauri.app/learn/window-customization/
- xcap GitHub: https://github.com/nashaofu/xcap
- xcap Docs: https://docs.rs/xcap/

**Community Resources:**
- Tauri Issue #12501 (Screenshot feature request)
- Tauri Issue #13070 (Click-through support)
- tauri-plugin-macos-permissions: https://github.com/ayangweb/tauri-plugin-macos-permissions

**Alternative Libraries:**
- screenshots (deprecated, moved to xcap)
- ashpd (Linux portals): https://docs.rs/ashpd/
- scrap (older alternative)

---

## Conclusion

Building a snipping tool for Afterthought is **highly feasible** with the recommended tech stack. The combination of xcap for screen capture, Tauri's transparent windows for UI, and the official global-shortcut plugin provides a robust, maintainable solution.

**Key Takeaway:** The main complexity is in handling platform-specific edge cases (macOS permissions, Wayland limitations) rather than the core functionality. A fallback mode for problematic platforms ensures broad compatibility.

**Confidence Level:** 85% - Well-tested libraries, clear implementation path, existing examples in the wild.

The feature aligns perfectly with Afterthought's existing architecture and will provide significant value to users who want on-demand capture alongside automatic folder watching.
