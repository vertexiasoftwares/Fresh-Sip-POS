# Vertexia POS — Release & Installation Guide (v1.0.0)

## 1. System Requirements
- **OS**: Windows 10 or Windows 11 (64-bit x64)
- **RAM**: 4 GB minimum (8 GB recommended)
- **Disk Space**: 1.5 GB free space for application & PostgreSQL data
- **Network**: None required (100% offline-first; optional LAN mode for multi-counter setups)

## 2. Customer Installation Guide
1. Double-click `Vertexia POS Setup 1.0.0.exe` (unsigned installer — if Windows SmartScreen appears, click **More info** → **Run anyway**).
2. Choose your installation folder (no administrator privileges required for per-user install) and click **Install**.
3. Launch **Vertexia POS** from the Desktop or Start Menu shortcut.
4. On first launch, wait for the startup screen while the local PostgreSQL database initializes, then complete the **First-Time Setup** form (Shop Name, Main Branch, Enabled Beverage/Dessert Modules, and Owner Account).

## 3. Starting, Closing & Data Preservation
- Launch from the Desktop/Start Menu shortcut. Only one instance runs at a time.
- Closing the window gracefully stops the local backend and PostgreSQL database.
- **Persistent Data Location**: `%LOCALAPPDATA%\VertexiaPOS\` (stores `pgdata/`, `config/runtime.json`, `uploads/`, `backups/`, and `logs/`).
- **Updates & Uninstallation**: Running a newer offline installer or uninstalling preserves `%LOCALAPPDATA%\VertexiaPOS\` business data by default.

## 4. Receipt Printer Configuration
- Go to **Settings → Offline Backup, Restore & Printer**.
- Select your installed 58mm or 80mm printer (or **System Print Dialog**) and click **Test Print**.
- Set **Receipt Width** (`58mm` or `80mm`) under **Settings → POS Settings** and click **Save Profile**.

## 5. Backup & Restore
- Open **Settings → Offline Backup, Restore & Printer**.
- **Manual / Automatic Backup**: Configure daily or weekly automatic backups and select a destination folder (recommended: an external USB drive; backups on the same disk do not protect against disk failure). Missed backups when the PC was off run automatically on next startup.
- **Restore**: Select an available backup and click **Restore** (Owner only). A safety backup is created automatically before restoring.

## 6. Optional LAN Mode (Multi-Counter)
- Disabled by default (`127.0.0.1` loopback only). PostgreSQL is never exposed to the network.
- To allow another counter on the same local Wi-Fi/LAN, enable LAN mode in `desktop-settings.json` (`"lanEnabled": true`), restart the app, and allow TCP port `4010` in Windows Defender Firewall for Private networks.

## 7. Build Instructions (Developers)
```powershell
npm install
cd server; npm install; cd ..
cd desktop; npm install; cd ..
powershell -ExecutionPolicy Bypass -File .\desktop\scripts\prepare-bundle.ps1
cd desktop; npm run dist
```

## 8. Known Limitations
- Installer is **unsigned** (no commercial EV/OV code-signing certificate), so Windows SmartScreen will show an unrecognized publisher prompt.
- Physical thermal printer hardware and multi-counter LAN firewall setups were not physically tested in this environment; browser/OS printing and loopback operation are verified.
