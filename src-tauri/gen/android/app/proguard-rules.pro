# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# Tauri lädt die Klasse und den Befehl per Reflection.
-keep class org.lexlata.GeraeteklassePlugin {
    public <init>(android.app.Activity);
    @app.tauri.annotation.Command <methods>;
}

# Nativer Dateiaustausch: Rust lädt das Plugin und Tauri liest JSON-Argumente per Reflection.
-keep class org.lexlata.DateiaustauschPlugin {
    public <init>(android.app.Activity);
    @app.tauri.annotation.Command <methods>;
    @app.tauri.annotation.ActivityCallback <methods>;
}
-keep class org.lexlata.DateiauswahlArgumente { *; }
-keep class org.lexlata.DateiausgabeArgumente { *; }
