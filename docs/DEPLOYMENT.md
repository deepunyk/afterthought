# Deployment & Distribution Guide

This guide covers building, code signing, and distributing Afterthought desktop apps for macOS and Windows.

## Table of Contents

- [Build Process](#build-process)
- [Code Signing](#code-signing)
- [Distribution Channels](#distribution-channels)
- [Auto-Updates](#auto-updates)
- [CI/CD Pipeline](#cicd-pipeline)
- [Release Checklist](#release-checklist)

---

## Build Process

### Development Build

```bash
# Run in development mode (hot-reload)
npm run tauri dev
```

### Production Build

```bash
# Build for production
npm run tauri build
```

**Output Locations:**

**macOS:**
```
src-tauri/target/release/bundle/
├── dmg/
│   └── Afterthought_0.1.0_x64.dmg         # Intel installer
│   └── Afterthought_0.1.0_aarch64.dmg     # Apple Silicon installer
└── macos/
    └── Afterthought.app                    # Unsigned app bundle
```

**Windows:**
```
src-tauri/target/release/bundle/
├── msi/
│   └── Afterthought_0.1.0_x64_en-US.msi   # Windows installer
└── nsis/
    └── Afterthought_0.1.0_x64-setup.exe    # NSIS installer
```

### Universal macOS Build

Build a single binary that works on both Intel and Apple Silicon:

```bash
npm run tauri build -- --target universal-apple-darwin
```

This creates a Universal binary (larger file, ~2x size, but convenient for users).

---

## Code Signing

Code signing is **required** to avoid security warnings when users install your app.

### macOS Code Signing

**Prerequisites:**
1. Apple Developer Account ($99/year)
2. Developer ID Application Certificate
3. Apple ID app-specific password

**Step 1: Get Certificates**

1. Go to [Apple Developer](https://developer.apple.com/account/resources/certificates/list)
2. Create "Developer ID Application" certificate
3. Download and install in Keychain Access

**Step 2: Configure Tauri**

Update `src-tauri/tauri.conf.json`:

```json
{
  "tauri": {
    "bundle": {
      "macOS": {
        "signingIdentity": "Developer ID Application: Your Name (TEAM_ID)",
        "entitlements": "path/to/entitlements.plist",
        "exceptionDomain": "afterthought.app"
      }
    }
  }
}
```

**Step 3: Build & Sign**

```bash
# Tauri automatically signs during build if certificates are present
npm run tauri build
```

**Step 4: Notarize (macOS 10.14+)**

Notarization is required for Gatekeeper:

```bash
# Install Apple's notarization tool
npm install -g notarytool

# Notarize the DMG
xcrun notarytool submit \
  "src-tauri/target/release/bundle/dmg/Afterthought_0.1.0_x64.dmg" \
  --apple-id "your@email.com" \
  --password "app-specific-password" \
  --team-id "TEAM_ID" \
  --wait

# Staple notarization ticket
xcrun stapler staple \
  "src-tauri/target/release/bundle/dmg/Afterthought_0.1.0_x64.dmg"
```

**Verification:**

```bash
# Verify signature
codesign --verify --deep --strict Afterthought.app

# Check notarization
spctl --assess --verbose Afterthought.app
```

---

### Windows Code Signing

**Prerequisites:**
1. Code signing certificate (EV or OV certificate, ~$300/year)
2. Options:
   - Sectigo, DigiCert, GlobalSign
   - Or use SignPath (free for open source)

**Step 1: Install Certificate**

1. Purchase EV/OV certificate
2. Install on Windows machine (or use hardware token)

**Step 2: Configure Tauri**

Update `src-tauri/tauri.conf.json`:

```json
{
  "tauri": {
    "bundle": {
      "windows": {
        "certificateThumbprint": "YOUR_CERT_THUMBPRINT",
        "timestampUrl": "http://timestamp.digicert.com",
        "tsp": false
      }
    }
  }
}
```

**Step 3: Sign Installer**

```bash
# Tauri signs automatically if certificate is installed
npm run tauri build
```

**Verification:**

```powershell
# Verify signature
signtool verify /pa Afterthought_0.1.0_x64_en-US.msi
```

**Note**: Without code signing, Windows SmartScreen will show warnings. Users can still install, but it looks unprofessional.

---

## Distribution Channels

### 1. Direct Download (Primary)

Host installers on your website (afterthought.app).

**Recommended Hosting:**
- **GitHub Releases** (free, reliable)
- **Cloudflare R2** (free egress)
- **Vercel** (if static site)

**Download Page:**
```html
<!-- afterthought.app/download -->
<h1>Download Afterthought</h1>

<!-- Auto-detect OS and show appropriate button -->
<button id="download-mac">Download for macOS</button>
<button id="download-windows">Download for Windows</button>

<!-- Direct links -->
<a href="https://github.com/you/afterthought/releases/latest/download/Afterthought-macOS.dmg">
  macOS Intel
</a>
<a href="https://github.com/you/afterthought/releases/latest/download/Afterthought-macOS-ARM.dmg">
  macOS Apple Silicon
</a>
<a href="https://github.com/you/afterthought/releases/latest/download/Afterthought-Windows.msi">
  Windows
</a>
```

---

### 2. Package Managers

#### Homebrew (macOS)

Create a Homebrew Cask:

**File**: `Casks/afterthought.rb` in homebrew-cask repo

```ruby
cask "afterthought" do
  version "0.1.0"
  sha256 "abc123..."

  url "https://github.com/you/afterthought/releases/download/v#{version}/Afterthought-macOS.dmg"
  name "Afterthought"
  desc "Screenshot manager with AI task extraction"
  homepage "https://afterthought.app"

  app "Afterthought.app"

  zap trash: [
    "~/Library/Application Support/com.afterthought.app",
    "~/Library/Preferences/com.afterthought.app.plist",
  ]
end
```

**Installation:**
```bash
brew install afterthought
```

---

#### winget (Windows)

Submit to [winget-pkgs](https://github.com/microsoft/winget-pkgs):

**File**: `manifests/a/Afterthought/Afterthought/0.1.0/Afterthought.Afterthought.yaml`

```yaml
PackageIdentifier: Afterthought.Afterthought
PackageVersion: 0.1.0
PackageName: Afterthought
Publisher: Your Name
License: MIT
ShortDescription: Screenshot manager with AI task extraction
Installers:
  - Architecture: x64
    InstallerType: msi
    InstallerUrl: https://github.com/you/afterthought/releases/download/v0.1.0/Afterthought-Windows.msi
    InstallerSha256: abc123...
```

**Installation:**
```powershell
winget install Afterthought
```

---

### 3. App Stores (Optional)

#### Mac App Store

**Pros:**
- Reach non-technical users
- Automatic updates
- Trust factor

**Cons:**
- $99/year Apple Developer fee
- Review process (1-3 days)
- Sandboxing restrictions (may limit file access)
- Revenue split (15-30%)

**Requirements:**
- Different code signing (Mac App Store certificate)
- Sandbox entitlements
- App Store Connect setup

**Submission Process:**
1. Prepare app bundle with App Store signing
2. Create app in App Store Connect
3. Upload via Xcode or Transporter
4. Fill out metadata, screenshots
5. Submit for review

---

#### Microsoft Store

**Pros:**
- Reach Windows users
- Auto-updates

**Cons:**
- $19 one-time registration fee
- Review process
- Less popular than direct downloads

**Submission:**
1. Create MSIX package (instead of MSI)
2. Register at [Partner Center](https://partner.microsoft.com/)
3. Upload package
4. Submit for review

---

## Auto-Updates

Tauri has built-in auto-updater using GitHub Releases.

### Setup

**1. Configure Updater**

Update `src-tauri/tauri.conf.json`:

```json
{
  "tauri": {
    "updater": {
      "active": true,
      "endpoints": [
        "https://github.com/your-username/afterthought/releases/latest/download/latest.json"
      ],
      "dialog": true,
      "pubkey": "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDJGQ..."
    }
  }
}
```

**2. Generate Key Pair**

```bash
# Generate signing keys (one-time)
npm run tauri signer generate -- -w ~/.tauri/afterthought.key

# This creates:
# - Private key: ~/.tauri/afterthought.key (keep secret!)
# - Public key: (copy to tauri.conf.json)
```

**3. Build & Sign Release**

```bash
# Set private key env var
export TAURI_PRIVATE_KEY=$(cat ~/.tauri/afterthought.key)
export TAURI_KEY_PASSWORD="your-key-password"

# Build (creates signed bundles + latest.json)
npm run tauri build
```

**4. Create GitHub Release**

```bash
# Create release with signed bundles
gh release create v0.1.0 \
  src-tauri/target/release/bundle/dmg/*.dmg \
  src-tauri/target/release/bundle/msi/*.msi \
  src-tauri/target/release/bundle/macos/*.app.tar.gz \
  src-tauri/target/release/bundle/macos/*.app.tar.gz.sig \
  --title "Version 0.1.0" \
  --notes "Initial release"
```

**5. App Auto-Updates**

On launch, the app will:
1. Check GitHub for `latest.json`
2. Compare versions
3. If newer available, show dialog: "Update available!"
4. Download & install update
5. Restart app

**User Experience:**
```
┌─────────────────────────────────────┐
│  Update Available                   │
│                                     │
│  Version 0.2.0 is now available.    │
│  You're currently on 0.1.0.         │
│                                     │
│  [Update Now]  [Remind Me Later]    │
└─────────────────────────────────────┘
```

---

## CI/CD Pipeline

Automate builds using GitHub Actions.

### GitHub Actions Workflow

**File**: `.github/workflows/release.yml`

```yaml
name: Release

on:
  push:
    tags:
      - 'v*' # Trigger on version tags: v0.1.0, v1.0.0, etc.

jobs:
  release:
    strategy:
      matrix:
        platform: [macos-latest, windows-latest]
    runs-on: ${{ matrix.platform }}

    steps:
      - name: Checkout code
        uses: actions/checkout@v3

      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: 18

      - name: Setup Rust
        uses: dtolnay/rust-toolchain@stable

      - name: Install dependencies (macOS)
        if: matrix.platform == 'macos-latest'
        run: |
          brew install create-dmg

      - name: Install frontend dependencies
        run: npm install

      - name: Build app
        env:
          TAURI_PRIVATE_KEY: ${{ secrets.TAURI_PRIVATE_KEY }}
          TAURI_KEY_PASSWORD: ${{ secrets.TAURI_KEY_PASSWORD }}
        run: npm run tauri build

      - name: Upload Release Assets
        uses: softprops/action-gh-release@v1
        with:
          files: |
            src-tauri/target/release/bundle/**/*.dmg
            src-tauri/target/release/bundle/**/*.msi
            src-tauri/target/release/bundle/**/*.sig
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

### Secrets Configuration

Add these to GitHub repository secrets:

1. `TAURI_PRIVATE_KEY` - Your signing key
2. `TAURI_KEY_PASSWORD` - Key password
3. `APPLE_CERTIFICATE` (optional) - macOS signing cert
4. `APPLE_PASSWORD` (optional) - For notarization

---

## Release Checklist

Before releasing a new version:

### Pre-Release (1 week before)

- [ ] Code freeze (no new features)
- [ ] Final bug fixes only
- [ ] Update `CHANGELOG.md`
- [ ] Bump version in `package.json` and `src-tauri/Cargo.toml`
- [ ] Test on clean machines (macOS, Windows)
- [ ] Run manual QA tests
- [ ] Update documentation

### Build & Sign (Release Day)

- [ ] Create git tag: `git tag v0.1.0`
- [ ] Push tag: `git push origin v0.1.0`
- [ ] CI builds & signs automatically
- [ ] Download artifacts, test installers
- [ ] Verify code signatures
- [ ] Notarize macOS app (if not automated)

### Distribution

- [ ] Create GitHub Release (with changelog)
- [ ] Update website download links
- [ ] Submit to Homebrew (if new version)
- [ ] Submit to winget (if new version)
- [ ] Update app stores (if applicable)

### Announcement

- [ ] Tweet launch announcement
- [ ] Post on Product Hunt (if major version)
- [ ] Email users (if opted in)
- [ ] Post in Discord/community
- [ ] Update docs website

### Post-Release (1 week after)

- [ ] Monitor error reports (Sentry)
- [ ] Respond to GitHub issues
- [ ] Track download metrics
- [ ] Collect user feedback
- [ ] Plan hotfix if needed

---

## Versioning

Follow [Semantic Versioning](https://semver.org/):

- **Major** (1.0.0): Breaking changes
- **Minor** (0.1.0): New features, backwards compatible
- **Patch** (0.1.1): Bug fixes only

**Examples:**
- `0.1.0` - MVP release
- `0.2.0` - Added Windows support
- `0.2.1` - Fixed crash bug
- `1.0.0` - Stable release

---

## Troubleshooting

### macOS: "App is damaged and can't be opened"

**Cause**: Unsigned or improperly signed app.

**Solution**:
```bash
# Remove quarantine attribute
xattr -cr Afterthought.app
```

Or properly sign and notarize.

---

### Windows: SmartScreen Warning

**Cause**: App not code signed.

**Solution**:
- Get EV certificate ($300/year)
- Or use SignPath (free for open source)
- Or accept that some users will see warning

---

### Auto-Update Not Working

**Debug**:
1. Check `latest.json` URL is accessible
2. Verify public key matches private key
3. Check console logs for errors
4. Test with `RUST_LOG=info` env var

---

## Resources

- [Tauri Docs](https://tauri.app/v1/guides/)
- [Apple Code Signing](https://developer.apple.com/support/code-signing/)
- [Windows Code Signing](https://docs.microsoft.com/en-us/windows/win32/seccrypto/cryptography-tools)
- [GitHub Actions](https://docs.github.com/en/actions)

---

**Last Updated**: 2025-01-10
