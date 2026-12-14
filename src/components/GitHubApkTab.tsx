import React, { useEffect, useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderGit2,
  KeyRound,
  Smartphone,
  UploadCloud,
} from 'lucide-react';
import projectFiles from 'virtual:project-files';
import { pushProjectToGitHub, type GitHubPushResult } from '../utils/githubPush';
import { PWAInstallButton } from './PWAInstallButton';

const WORKFLOW_YAML = `name: Build Signed Android APK & Play Store AAB

on:
  push:
    branches: [ main, master ]
  pull_request:
    branches: [ main, master ]
  workflow_dispatch:

jobs:
  build-android-release:
    name: Build Signed Release APK & Play Store AAB
    runs-on: ubuntu-latest

    steps:
      - name: Checkout Repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Setup Java 21
        uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '21'

      - name: Install Dependencies
        run: npm install --no-audit --no-fund --legacy-peer-deps

      - name: Install Capacitor Android Platform
        run: npm install @capacitor/cli@^8 @capacitor/android@^8 --no-save --no-audit --no-fund --legacy-peer-deps

      - name: Build Web Bundle
        env:
          VITE_IS_NATIVE_BUILD: 'true'
        run: |
          npm run build
          rm -rf dist/assets/aistudio

      - name: Add or Sync Capacitor Android Project
        run: |
          if [ ! -d "android" ]; then
            npx cap add android
          fi
          npx cap sync android

      - name: Configure Multi-Version Android Display, Insets & Downloads Plugin
        run: |
          node -e '
          const fs = require("fs");
          const path = require("path");
          const pkgDir = "android/app/src/main/java/com/salarycalc/biweekly";
          const mainAct = path.join(pkgDir, "MainActivity.java");
          const dlPluginPath = path.join(pkgDir, "DeviceDownloadsPlugin.java");

          if (fs.existsSync(pkgDir)) {
            const dlPluginSrc = [
              "package com.salarycalc.biweekly;",
              "",
              "import android.Manifest;",
              "import android.content.ContentResolver;",
              "import android.content.ContentValues;",
              "import android.content.pm.PackageManager;",
              "import android.database.Cursor;",
              "import android.media.MediaScannerConnection;",
              "import android.net.Uri;",
              "import android.os.Build;",
              "import android.os.Environment;",
              "import android.provider.MediaStore;",
              "import android.util.Base64;",
              "import androidx.core.content.ContextCompat;",
              "import com.getcapacitor.JSObject;",
              "import com.getcapacitor.PermissionState;",
              "import com.getcapacitor.Plugin;",
              "import com.getcapacitor.PluginCall;",
              "import com.getcapacitor.PluginMethod;",
              "import com.getcapacitor.annotation.CapacitorPlugin;",
              "import com.getcapacitor.annotation.Permission;",
              "import com.getcapacitor.annotation.PermissionCallback;",
              "import java.io.File;",
              "import java.io.FileOutputStream;",
              "import java.io.OutputStream;",
              "import java.text.SimpleDateFormat;",
              "import java.util.Date;",
              "import java.util.Locale;",
              "",
              "@CapacitorPlugin(",
              "  name = \\"DeviceDownloads\\",",
              "  permissions = {",
              "    @Permission(",
              "      strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE },",
              "      alias = \\"legacyStorage\\"",
              "    )",
              "  }",
              ")",
              "public class DeviceDownloadsPlugin extends Plugin {",
              "  @PluginMethod",
              "  public void saveToDownloads(PluginCall call) {",
              "    String rawName = call.getString(\\"filename\\");",
              "    String base64Data = call.getString(\\"base64Data\\");",
              "    String mimeType = call.getString(\\"mimeType\\", \\"application/octet-stream\\");",
              "    if (rawName == null || rawName.trim().isEmpty() || base64Data == null) {",
              "      call.reject(\\"Missing filename or base64Data\\");",
              "      return;",
              "    }",
              "    String safeName = new File(rawName).getName();",
              "    if (safeName.isEmpty()) {",
              "      safeName = \\"backup.json\\";",
              "    }",
              "    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {",
              "      if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {",
              "        requestPermissionForAlias(\\"legacyStorage\\", call, \\"legacyStoragePermissionCallback\\");",
              "        return;",
              "      }",
              "    }",
              "    writeFileToDownloads(call, safeName, base64Data, mimeType);",
              "  }",
              "",
              "  @PermissionCallback",
              "  private void legacyStoragePermissionCallback(PluginCall call) {",
              "    if (getPermissionState(\\"legacyStorage\\") == PermissionState.GRANTED) {",
              "      String rawName = call.getString(\\"filename\\", \\"backup.json\\");",
              "      String base64Data = call.getString(\\"base64Data\\", \\"\\");",
              "      String mimeType = call.getString(\\"mimeType\\", \\"application/octet-stream\\");",
              "      String safeName = new File(rawName).getName();",
              "      writeFileToDownloads(call, safeName, base64Data, mimeType);",
              "    } else {",
              "      call.reject(\\"Storage permission denied\\");",
              "    }",
              "  }",
              "",
              "  private void writeFileToDownloads(PluginCall call, String filename, String base64Data, String mimeType) {",
              "    try {",
              "      String cleanBase64 = base64Data;",
              "      int commaIdx = cleanBase64.indexOf(\\",\\");",
              "      if (commaIdx >= 0) {",
              "        cleanBase64 = cleanBase64.substring(commaIdx + 1);",
              "      }",
              "      byte[] bytes = Base64.decode(cleanBase64, Base64.DEFAULT);",
              "      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {",
              "        ContentResolver resolver = getContext().getContentResolver();",
              "        Uri collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;",
              "        Uri itemUri = insertDownloadEntry(resolver, collection, filename, mimeType);",
              "        if (itemUri == null) {",
              "          filename = appendTimestamp(filename);",
              "          itemUri = insertDownloadEntry(resolver, collection, filename, mimeType);",
              "        }",
              "        if (itemUri == null) {",
              "          call.reject(\\"Could not create file in Downloads folder\\");",
              "          return;",
              "        }",
              "        try (OutputStream out = resolver.openOutputStream(itemUri, \\"w\\")) {",
              "          if (out == null) {",
              "            resolver.delete(itemUri, null, null);",
              "            call.reject(\\"Could not open Downloads output stream\\");",
              "            return;",
              "          }",
              "          out.write(bytes);",
              "          out.flush();",
              "        } catch (Exception writeErr) {",
              "          resolver.delete(itemUri, null, null);",
              "          throw writeErr;",
              "        }",
              "        ContentValues finalizeValues = new ContentValues();",
              "        finalizeValues.put(MediaStore.Downloads.IS_PENDING, 0);",
              "        resolver.update(itemUri, finalizeValues, null, null);",
              "        String finalName = resolveDisplayName(resolver, itemUri, filename);",
              "        JSObject result = new JSObject();",
              "        result.put(\\"uri\\", itemUri.toString());",
              "        result.put(\\"filename\\", finalName);",
              "        result.put(\\"location\\", \\"Download/\\" + finalName);",
              "        call.resolve(result);",
              "      } else {",
              "        File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);",
              "        if (!downloadsDir.exists() && !downloadsDir.mkdirs()) {",
              "          call.reject(\\"Could not access Downloads folder\\");",
              "          return;",
              "        }",
              "        File target = resolveNonCollidingFile(downloadsDir, filename);",
              "        try (FileOutputStream fos = new FileOutputStream(target, false)) {",
              "          fos.write(bytes);",
              "          fos.flush();",
              "        }",
              "        MediaScannerConnection.scanFile(getContext(), new String[] { target.getAbsolutePath() }, new String[] { mimeType }, null);",
              "        JSObject result = new JSObject();",
              "        result.put(\\"uri\\", Uri.fromFile(target).toString());",
              "        result.put(\\"filename\\", target.getName());",
              "        result.put(\\"location\\", \\"Download/\\" + target.getName());",
              "        call.resolve(result);",
              "      }",
              "    } catch (Exception e) {",
              "      call.reject(\\"Failed to save to Downloads: \\" + e.getMessage(), e);",
              "    }",
              "  }",
              "",
              "  private Uri insertDownloadEntry(ContentResolver resolver, Uri collection, String displayName, String mimeType) {",
              "    try {",
              "      ContentValues values = new ContentValues();",
              "      values.put(MediaStore.Downloads.DISPLAY_NAME, displayName);",
              "      values.put(MediaStore.Downloads.MIME_TYPE, mimeType);",
              "      values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);",
              "      values.put(MediaStore.Downloads.IS_PENDING, 1);",
              "      return resolver.insert(collection, values);",
              "    } catch (Exception ignored) {",
              "      return null;",
              "    }",
              "  }",
              "",
              "  private String resolveDisplayName(ContentResolver resolver, Uri uri, String fallback) {",
              "    try (Cursor cursor = resolver.query(uri, new String[] { MediaStore.MediaColumns.DISPLAY_NAME }, null, null, null)) {",
              "      if (cursor != null && cursor.moveToFirst()) {",
              "        String name = cursor.getString(0);",
              "        if (name != null && !name.isEmpty()) return name;",
              "      }",
              "    } catch (Exception ignored) {}",
              "    return fallback;",
              "  }",
              "",
              "  private String appendTimestamp(String filename) {",
              "    String stamp = new SimpleDateFormat(\\"HHmmss\\", Locale.US).format(new Date());",
              "    int dot = filename.lastIndexOf(\\".\\");",
              "    if (dot > 0) {",
              "      return filename.substring(0, dot) + \\"_\\" + stamp + filename.substring(dot);",
              "    }",
              "    return filename + \\"_\\" + stamp;",
              "  }",
              "",
              "  private File resolveNonCollidingFile(File dir, String filename) {",
              "    File candidate = new File(dir, filename);",
              "    if (!candidate.exists()) return candidate;",
              "    int dot = filename.lastIndexOf(\\".\\");",
              "    String base = dot > 0 ? filename.substring(0, dot) : filename;",
              "    String ext = dot > 0 ? filename.substring(dot) : \\"\\";",
              "    for (int i = 1; i <= 99; i++) {",
              "      File numbered = new File(dir, base + \\" (\\" + i + \\")\\" + ext);",
              "      if (!numbered.exists()) return numbered;",
              "    }",
              "    return new File(dir, appendTimestamp(filename));",
              "  }",
              "}",
              ""
            ].join("\\n");
            fs.writeFileSync(dlPluginPath, dlPluginSrc, "utf8");
          }

          if (fs.existsSync(mainAct)) {
            const javaSrc = \`package com.salarycalc.biweekly;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(DeviceDownloadsPlugin.class);
    super.onCreate(savedInstanceState);

    Window window = getWindow();
    window.getDecorView().setBackgroundColor(Color.parseColor("#F8FAFC"));

    WindowInsetsControllerCompat controller =
        WindowCompat.getInsetsController(window, window.getDecorView());
    if (controller != null) {
      controller.setAppearanceLightStatusBars(true);
      controller.setAppearanceLightNavigationBars(true);
    }

    if (Build.VERSION.SDK_INT >= 35) {
      WindowCompat.setDecorFitsSystemWindows(window, false);
      View content = findViewById(android.R.id.content);
      if (content != null) {
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
          Insets insets = windowInsets.getInsets(
              WindowInsetsCompat.Type.systemBars()
                  | WindowInsetsCompat.Type.displayCutout()
                  | WindowInsetsCompat.Type.ime()
          );
          view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
          return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(content);
      }
    } else {
      WindowCompat.setDecorFitsSystemWindows(window, true);
      window.setStatusBarColor(Color.WHITE);
      window.setNavigationBarColor(Color.WHITE);
    }
  }
}
\`;
            fs.writeFileSync(mainAct, javaSrc, "utf8");
          }

          const manifestPath = "android/app/src/main/AndroidManifest.xml";
          if (fs.existsSync(manifestPath)) {
            let xml = fs.readFileSync(manifestPath, "utf8");
            if (!xml.includes("android:windowSoftInputMode")) {
              xml = xml.replace(
                /(<activity[^>]*android:name="[^"]*MainActivity"[^>]*)>/,
                "$1\\n            android:windowSoftInputMode=\\"adjustResize\\">"
              );
            }
            if (!xml.includes("android.permission.WRITE_EXTERNAL_STORAGE")) {
              xml = xml.replace(
                /<application/,
                "    <uses-permission android:name=\\"android.permission.WRITE_EXTERNAL_STORAGE\\" android:maxSdkVersion=\\"28\\" />\\n    <uses-permission android:name=\\"android.permission.READ_EXTERNAL_STORAGE\\" android:maxSdkVersion=\\"32\\" />\\n\\n    <application"
              );
            }
            fs.writeFileSync(manifestPath, xml, "utf8");
          }
          '

      - name: Apply Custom Payroll Launcher Icons & HD Splash
        run: |
          node -e '
          const fs = require("fs");
          const path = require("path");
          const resDir = "android/app/src/main/res";
          const icon1024 = "public/icon-1024x1024.png";
          const icon512 = "public/pwa-512x512.png";
          const icon192 = "public/pwa-192x192.png";
          const iconMask = "public/pwa-maskable-512x512.png";
          const splashPort = "public/splash-hd.png";
          const splashLand = "public/splash-land-hd.png";
          if (fs.existsSync(resDir) && fs.existsSync(icon512)) {
            const densities = ["mipmap-mdpi", "mipmap-hdpi", "mipmap-xhdpi", "mipmap-xxhdpi", "mipmap-xxxhdpi"];
            for (const d of densities) {
              const dir = path.join(resDir, d);
              fs.mkdirSync(dir, { recursive: true });
              const baseIcon =
                d === "mipmap-xxxhdpi" && fs.existsSync(icon1024)
                  ? icon1024
                  : d === "mipmap-xxhdpi"
                  ? icon512
                  : icon192;
              fs.copyFileSync(baseIcon, path.join(dir, "ic_launcher.png"));
              fs.copyFileSync(baseIcon, path.join(dir, "ic_launcher_round.png"));
              if (fs.existsSync(iconMask)) {
                fs.copyFileSync(iconMask, path.join(dir, "ic_launcher_foreground.png"));
              }
            }
            const bgXml = path.join(resDir, "values/ic_launcher_background.xml");
            fs.mkdirSync(path.dirname(bgXml), { recursive: true });
            fs.writeFileSync(bgXml, "<?xml version=\\"1.0\\" encoding=\\"utf-8\\"?>\\n<resources>\\n    <color name=\\"ic_launcher_background\\">#061814</color>\\n</resources>\\n");

            if (fs.existsSync(splashPort)) {
              for (const folder of ["drawable", "drawable-port-xxhdpi"]) {
                const dir = path.join(resDir, folder);
                fs.mkdirSync(dir, { recursive: true });
                fs.copyFileSync(splashPort, path.join(dir, "splash.png"));
              }
            }
            if (fs.existsSync(splashLand)) {
              const dir = path.join(resDir, "drawable-land-xxhdpi");
              fs.mkdirSync(dir, { recursive: true });
              fs.copyFileSync(splashLand, path.join(dir, "splash.png"));
            }
          }
          '

      - name: Prepare Release Keystore
        env:
          KEYSTORE_B64: \${{ secrets.ANDROID_KEYSTORE_BASE64 }}
          SECRET_STORE_PASS: \${{ secrets.KEYSTORE_PASSWORD }}
          SECRET_KEY_ALIAS: \${{ secrets.KEY_ALIAS }}
          SECRET_KEY_PASS: \${{ secrets.KEY_PASSWORD }}
        run: |
          if [ -n "$KEYSTORE_B64" ]; then
            echo "$KEYSTORE_B64" | base64 --decode > android/app/release-keystore.jks
            STORE_PASS="\${SECRET_STORE_PASS:-PayrollRelease2026!}"
            echo "ANDROID_KEYSTORE_PASS=$STORE_PASS" >> $GITHUB_ENV
            echo "ANDROID_KEY_ALIAS=\${SECRET_KEY_ALIAS:-payroll}" >> $GITHUB_ENV
            echo "ANDROID_KEY_PASS=\${SECRET_KEY_PASS:-$STORE_PASS}" >> $GITHUB_ENV
            echo "AUTO_GENERATED_KEYSTORE=false" >> $GITHUB_ENV
          else
            PASS="PayrollRelease2026!"
            keytool -genkeypair -v \\
              -keystore android/app/release-keystore.jks \\
              -storetype PKCS12 \\
              -alias payroll \\
              -keyalg RSA -keysize 2048 -validity 10000 \\
              -storepass "$PASS" -keypass "$PASS" \\
              -dname "CN=Payroll, OU=Mobile, O=Muhammad Imran Akram, L=Lahore, S=Punjab, C=PK"
            keytool -list -v -keystore android/app/release-keystore.jks -alias payroll -storepass "$PASS" > android/signing-info.txt
            base64 -w 0 android/app/release-keystore.jks > android/release-keystore.base64.txt
            echo "ANDROID_KEYSTORE_PASS=$PASS" >> $GITHUB_ENV
            echo "ANDROID_KEY_ALIAS=payroll" >> $GITHUB_ENV
            echo "ANDROID_KEY_PASS=$PASS" >> $GITHUB_ENV
            echo "AUTO_GENERATED_KEYSTORE=true" >> $GITHUB_ENV
          fi

      - name: Configure Release Signing & Version in Gradle
        run: |
          node -e '
          const fs = require("fs");
          const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
          const verName = pkg.version || "1.1.0";
          const runNum = Math.max(1, parseInt(process.env.GITHUB_RUN_NUMBER || "1", 10) || 1);
          const verCode = Math.max(2, 10 + runNum);
          const p = "android/app/build.gradle";
          let g = fs.readFileSync(p, "utf8");
          g = g.replace(/versionCode\\s+\\d+/, \`versionCode \${verCode}\`);
          g = g.replace(/versionName\\s+"[^"]*"/, \`versionName "\${verName}"\`);
          if (!g.includes("signingConfigs")) {
            const sigBlock = \`    signingConfigs {\\n        release {\\n            storeFile file("release-keystore.jks")\\n            storePassword System.getenv("ANDROID_KEYSTORE_PASS")\\n            keyAlias System.getenv("ANDROID_KEY_ALIAS")\\n            keyPassword System.getenv("ANDROID_KEY_PASS")\\n        }\\n    }\\n    buildTypes {\`;
            g = g.replace(/^\\s*buildTypes\\s*\\{/m, sigBlock);
            g = g.replace(/(buildTypes\\s*\\{\\s*release\\s*\\{)/, "$1\\n            signingConfig signingConfigs.release");
          }
          fs.writeFileSync(p, g);
          console.log(\`Configured Android versionCode=\${verCode}, versionName=\${verName}\`);
          '

      - name: Ensure Gradle Wrapper Executable
        run: chmod +x android/gradlew

      - name: Build Signed Release APK & Play Store AAB
        working-directory: android
        run: |
          ./gradlew assembleRelease bundleRelease --no-daemon
          ls -lh app/build/outputs/apk/release/app-release.apk app/build/outputs/bundle/release/app-release.aab

      - name: Upload Signed Release APK
        uses: actions/upload-artifact@v4
        with:
          name: payroll-release-signed-apk
          path: android/app/build/outputs/apk/release/app-release.apk
          retention-days: 30

      - name: Upload Google Play Store AAB Bundle
        uses: actions/upload-artifact@v4
        with:
          name: payroll-playstore-aab
          path: android/app/build/outputs/bundle/release/app-release.aab
          retention-days: 30

      - name: Upload Auto-Generated Keystore & SHA-256
        if: env.AUTO_GENERATED_KEYSTORE == 'true'
        uses: actions/upload-artifact@v4
        with:
          name: release-keystore-backup
          path: |
            android/app/release-keystore.jks
            android/release-keystore.base64.txt
            android/signing-info.txt
          retention-days: 30`;

const CREATE_TOKEN_URL =
  'https://github.com/settings/tokens/new?description=SalaryCalc%20APK%20Builder&scopes=repo,workflow';

export const GitHubApkTab: React.FC = () => {
  const [githubUser, setGithubUser] = useState<string>(
    () => localStorage.getItem('salarycalc_gh_user') || ''
  );
  const [repoName, setRepoName] = useState<string>(
    () => localStorage.getItem('salarycalc_gh_repo') || 'biweekly-salary-app'
  );
  const [branch, setBranch] = useState<string>('main');
  const [token, setToken] = useState<string>('');
  const [isPushing, setIsPushing] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);
  const [workflowScopeIssue, setWorkflowScopeIssue] = useState(false);
  const [pushResult, setPushResult] = useState<GitHubPushResult | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem('salarycalc_gh_user', githubUser);
    localStorage.setItem('salarycalc_gh_repo', repoName);
  }, [githubUser, repoName]);

  const cleanUser = githubUser.trim() || 'your-username';
  const cleanRepo = repoName.trim() || 'biweekly-salary-app';
  const repoUrl = `https://github.com/${cleanUser}/${cleanRepo}`;
  const actionsUrl = `${repoUrl}/actions`;
  const createRepoUrl = `https://github.com/new?name=${encodeURIComponent(cleanRepo)}`;

  const gitPushScript = `git init
git add .
git commit -m "Biweekly Salary Calculator Android APK setup"
git branch -M ${branch || 'main'}
git remote add origin https://${cleanUser}:YOUR_TOKEN@github.com/${cleanUser}/${cleanRepo}.git
git push -u origin ${branch || 'main'}`;

  const runPush = async (skipWorkflow: boolean) => {
    setPushError(null);
    setWorkflowScopeIssue(false);
    setPushResult(null);
    setIsPushing(true);
    setPushStatus('Connecting to GitHub...');

    try {
      const result = await pushProjectToGitHub({
        owner: githubUser,
        repo: repoName,
        branch,
        token,
        commitMessage: 'Biweekly Salary Calculator Android APK & Offline PWA',
        skipWorkflow,
        onProgress: (msg) => setPushStatus(msg),
      });
      if (result.owner) {
        setGithubUser(result.owner);
      }
      setPushResult(result);
      setPushStatus(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to push to GitHub.';
      const isWfError =
        msg.toLowerCase().includes('workflow') ||
        msg.toLowerCase().includes('refusing to allow');
      setWorkflowScopeIssue(isWfError);
      setPushError(msg);
      setPushStatus(null);
    } finally {
      setIsPushing(false);
    }
  };

  const handleDirectPush = (e: React.FormEvent) => {
    e.preventDefault();
    runPush(false);
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const downloadWorkflowFile = () => {
    const blob = new Blob([WORKFLOW_YAML], { type: 'text/yaml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'build-apk.yml';
    a.click();
    URL.revokeObjectURL(url);
  };

  const addWorkflowOnGitHubUrl = (ownerVal: string, repoVal: string, branchVal: string) =>
    `https://github.com/${encodeURIComponent(ownerVal)}/${encodeURIComponent(
      repoVal
    )}/new/${encodeURIComponent(branchVal)}?filename=${encodeURIComponent(
      '.github/workflows/build-apk.yml'
    )}&value=${encodeURIComponent(WORKFLOW_YAML)}`;

  return (
    <div className="space-y-6">
      {/* 4-Stage Android Release Pipeline Graphic */}
      <section className="rounded-2xl border border-slate-200 bg-slate-950 p-5 sm:p-6 text-white">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-4">
          <div>
            <h1 className="text-base font-bold tracking-tight text-white">
              Android Release &amp; Play Store Pipeline
            </h1>
            <p className="text-xs text-slate-400">
              Automated GitHub Actions workflow compiles, signs, and packages both APK and Play Store AAB
            </p>
          </div>
          <span className="font-mono text-[11px] font-semibold text-emerald-400 shrink-0">
            PKCS12 Keystore Signed · Release Ready
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            {
              step: '01',
              title: 'Web Bundle',
              sub: 'Vite + Tailwind + PWA',
              accent: 'text-teal-300 border-teal-500/30 bg-teal-500/10',
            },
            {
              step: '02',
              title: 'Capacitor Sync',
              sub: 'Native Android Project',
              accent: 'text-sky-300 border-sky-500/30 bg-sky-500/10',
            },
            {
              step: '03',
              title: 'Keystore Sign',
              sub: 'Release RSA-2048 Cert',
              accent: 'text-amber-300 border-amber-500/30 bg-amber-500/10',
            },
            {
              step: '04',
              title: 'APK + Store AAB',
              sub: 'app-release.apk & .aab',
              accent: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10',
            },
          ].map((stage, idx) => (
            <div
              key={stage.step}
              className="relative flex flex-col justify-between rounded-xl border border-white/10 bg-white/[0.04] p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex h-6 w-7 items-center justify-center rounded-md border font-mono text-[11px] font-bold ${stage.accent}`}
                >
                  {stage.step}
                </span>
                {idx < 3 && (
                  <svg
                    aria-hidden="true"
                    className="hidden lg:block h-4 w-4 text-slate-500"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </div>
              <div className="mt-2.5">
                <div className="text-xs font-semibold text-white">{stage.title}</div>
                <div className="text-[11px] text-slate-400 font-mono">{stage.sub}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Direct Token Links & One-Click GitHub Push */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-7">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Direct Token Link &amp; Push to GitHub
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Create a token with repo + workflow scopes, then push all {projectFiles.length} project files directly
              </p>
            </div>
            <FolderGit2 className="h-5 w-5 text-teal-700 shrink-0" />
          </div>

          {/* Direct Links Row */}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <a
              href={CREATE_TOKEN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
            >
              <KeyRound className="h-4 w-4 text-teal-400 shrink-0" />
              <span>1. Create GitHub Token (Auto-Scoped)</span>
              <ExternalLink className="h-3.5 w-3.5 opacity-75 shrink-0" />
            </a>

            <a
              href={createRepoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <FolderGit2 className="h-4 w-4 text-teal-700 shrink-0" />
              <span>2. Create New Repo (Optional)</span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            </a>
          </div>

          {/* Direct Push Form */}
          <form onSubmit={handleDirectPush} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  GitHub Username (Optional)
                </label>
                <input
                  type="text"
                  value={githubUser}
                  onChange={(e) => setGithubUser(e.target.value)}
                  placeholder="Auto from token"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  Repository Name
                </label>
                <input
                  type="text"
                  required
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  placeholder="biweekly-salary-app"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  Branch
                </label>
                <input
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="main"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                GitHub Token (kept only in memory)
              </label>
              <input
                type="password"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                autoComplete="off"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>

            {pushStatus && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-xs text-slate-700">
                {pushStatus}
              </div>
            )}

            {pushError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 space-y-2.5">
                <div className="font-semibold">{pushError}</div>
                {workflowScopeIssue && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => runPush(true)}
                      disabled={isPushing}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-800"
                    >
                      <UploadCloud className="h-3.5 w-3.5" />
                      <span>Push App Files First (Without Workflow)</span>
                    </button>
                    <a
                      href={CREATE_TOKEN_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-900 hover:bg-rose-100"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Or Generate Token with Workflow Scope</span>
                    </a>
                  </div>
                )}
              </div>
            )}

            {pushResult && (
              <div className="rounded-xl border border-teal-200 bg-teal-50 p-4 text-xs text-teal-900 space-y-2.5">
                <div className="font-semibold">
                  Pushed {pushResult.fileCount} files to {pushResult.owner}/{pushResult.repo} (
                  {pushResult.commitSha.slice(0, 7)})
                </div>
                {pushResult.skippedWorkflow ? (
                  <div>
                    App files pushed! Click <strong>Add build-apk.yml on GitHub</strong> below to commit the workflow file directly in your browser and trigger the APK build.
                  </div>
                ) : (
                  <div>
                    GitHub Actions is now building the signed <span className="font-mono font-semibold">app-release.apk</span> and Google Play Store <span className="font-mono font-semibold">app-release.aab</span> bundle. Open Actions to download them from Artifacts.
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {pushResult.skippedWorkflow && (
                    <a
                      href={addWorkflowOnGitHubUrl(
                        pushResult.owner,
                        pushResult.repo,
                        pushResult.branch
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Add build-apk.yml on GitHub</span>
                    </a>
                  )}
                  <a
                    href={pushResult.actionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open Actions &amp; Download APK</span>
                  </a>
                  <a
                    href={pushResult.commitUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3.5 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100"
                  >
                    <span>View Commit</span>
                  </a>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={isPushing}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <UploadCloud className="h-4 w-4" />
                <span>{isPushing ? 'Pushing Files...' : 'Push Project Files to GitHub'}</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  const { downloadProjectZip } = await import('../utils/zipExport');
                  await downloadProjectZip(`${cleanRepo}.zip`);
                }}
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Archive className="h-4 w-4 text-teal-700" />
                <span>Download Project ZIP</span>
              </button>

              <a
                href={actionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="h-4 w-4 text-slate-500" />
                <span>Open Actions</span>
              </a>
            </div>
          </form>
        </section>

        {/* Right Column: Step Guide + PWA */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h3 className="text-base font-semibold text-slate-900">
              How Auto APK Build Works
            </h3>
            <ol className="mt-3 space-y-3 text-sm text-slate-600">
              <li className="flex gap-3">
                <span className="font-mono text-xs font-bold text-teal-700 pt-0.5">01.</span>
                <span>
                  Click <strong>Create GitHub Token (Auto-Scoped)</strong>—it opens GitHub with both{' '}
                  <code className="font-mono text-xs text-slate-900">repo</code> and{' '}
                  <code className="font-mono text-xs text-slate-900">workflow</code> already ticked.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs font-bold text-teal-700 pt-0.5">02.</span>
                <span>
                  Paste the token and click <strong>Push Project Files to GitHub</strong>. Username is detected automatically from your token, and missing repos are created for you.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs font-bold text-teal-700 pt-0.5">03.</span>
                <span>
                  GitHub Actions runs <code className="font-mono text-xs text-slate-900">.github/workflows/build-apk.yml</code> and compiles both the signed{' '}
                  <code className="font-mono text-xs text-slate-900">app-release.apk</code> and Google Play Store{' '}
                  <code className="font-mono text-xs text-slate-900">app-release.aab</code>.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs font-bold text-teal-700 pt-0.5">04.</span>
                <span>
                  <strong>Google Play Store Publishing:</strong> Download <strong className="font-mono text-slate-900">payroll-playstore-aab</strong> (`.aab`) from Artifacts and upload it to{' '}
                  <a
                    href="https://play.google.com/console"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-teal-700 underline"
                  >
                    Google Play Console
                  </a>{' '}
                  (Internal Testing / Production). Apps installed via Play Store are verified by Play App Signing with no Play Protect sideload warning.
                </span>
              </li>
            </ol>
            <div className="mt-3 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-[11px] text-amber-900 leading-relaxed space-y-1">
              <div>
                <strong>Install Updates Without Uninstalling (Keystore Secret):</strong> To install new APKs directly over old ones, save <code className="font-mono">ANDROID_KEYSTORE_BASE64</code> in GitHub Repo Settings → Secrets using <code className="font-mono">release-keystore.base64.txt</code> from your <code className="font-mono">release-keystore-backup</code> artifact (otherwise each run creates a new signing key).
              </div>
              <div>
                <strong>Sideload Note:</strong> When installing a direct APK outside the Play Store, Android prompts once with <em>Install anyway</em>.
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <Smartphone className="h-5 w-5 text-teal-700 shrink-0 mt-0.5" />
              <div className="flex-1">
                <h3 className="text-sm font-semibold text-slate-900">
                  Instant Offline Mobile Install (PWA)
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Install directly on your Android home screen right now for full offline access without Play Protect warnings or waiting for an APK build.
                </p>
                <div className="mt-3">
                  <PWAInstallButton variant="card" />
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Terminal Git Push Alternative + Workflow File */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Terminal Git Push Commands &amp; Workflow File
            </h3>
            <p className="text-xs text-slate-500">
              Optional command-line push or download .github/workflows/build-apk.yml
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => copyText('git', gitPushScript)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              {copiedId === 'git' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-teal-700" />
                  <span>Copied Commands</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-slate-500" />
                  <span>Copy Git Commands</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={downloadWorkflowFile}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-teal-700" />
              <span>Download build-apk.yml</span>
            </button>
          </div>
        </div>
        <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-100">
          {gitPushScript}
        </pre>
      </section>
    </div>
  );
};
