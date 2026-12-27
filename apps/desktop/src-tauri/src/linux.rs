//! What only the Linux build needs: the AppImage's surroundings, the desktop's file manager
//! and WebKitGTK settings. See LINUX.md.

use std::path::PathBuf;

/// The folder relative file arguments belong to, when it is not the working directory.
/// An AppImage starts the app inside its own mount and keeps the real folder in `OWD`.
pub fn launch_folder() -> Option<PathBuf> {
    if !cfg!(target_os = "linux") {
        return None;
    }
    std::env::var_os("APPIMAGE")?;
    // A shell inside another AppImage passes these variables on to a normally installed app.
    let mount = std::fs::canonicalize(std::env::var_os("APPDIR")?).ok()?;
    if !std::env::current_exe().ok()?.starts_with(mount) {
        return None;
    }
    // Without FUSE the AppImage sets no OWD, but the shell's PWD is still the real folder.
    std::env::var_os("OWD")
        .or_else(|| std::env::var_os("PWD"))
        .map(PathBuf::from)
        .filter(|folder| folder.is_absolute())
}

#[cfg(target_os = "linux")]
mod desktop {
    use std::ffi::{OsStr, OsString};
    use std::path::Path;
    use std::process::{Command, Stdio};

    /// Variables the AppImage sets for its own libraries that hold no path to recognise.
    const APPIMAGE_ONLY: [&str; 5] = ["APPDIR", "APPIMAGE", "ARGV0", "OWD", "GTK_THEME"];

    /// `value` without the parts that point into the AppImage; `None` when nothing is left.
    /// Values that do not mention the AppImage come back unchanged.
    fn outside_appimage(value: &OsStr, appdir: &Path) -> Option<OsString> {
        let parts: Vec<_> = std::env::split_paths(value).collect();
        if !parts.iter().any(|part| part.starts_with(appdir)) {
            return Some(value.to_os_string());
        }
        let kept: Vec<_> = parts
            .into_iter()
            .filter(|part| !part.as_os_str().is_empty() && !part.starts_with(appdir))
            .collect();
        if kept.is_empty() { None } else { std::env::join_paths(kept).ok() }
    }

    /// Start a program of the system without waiting for it. From an AppImage it must not
    /// inherit the bundled libraries: a file manager or browser would load them and crash.
    pub fn run_host_program<S: AsRef<OsStr>>(program: &str, args: &[S]) -> std::io::Result<()> {
        let mut command = Command::new(program);
        command.args(args).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
        if let Some(appdir) = std::env::var_os("APPDIR").filter(|dir| Path::new(dir).is_absolute()) {
            for (key, value) in std::env::vars_os() {
                match outside_appimage(&value, Path::new(&appdir)) {
                    Some(kept) if kept == value => {}
                    Some(kept) => {
                        command.env(&key, kept);
                    }
                    None => {
                        command.env_remove(&key);
                    }
                }
            }
            for key in APPIMAGE_ONLY {
                command.env_remove(key);
            }
            command.current_dir("/");
        }
        let mut child = command.spawn()?;
        // Collect the exit status, or every opened folder leaves a zombie process behind.
        std::thread::spawn(move || {
            let _ = child.wait();
        });
        Ok(())
    }

    /// Ask the desktop's file manager to open the folder with `path` selected. False when
    /// none answers, as on a bare window manager.
    pub fn show_in_file_manager(path: &Path) -> bool {
        let Ok(url) = tauri::Url::from_file_path(path) else {
            return false;
        };
        let name = "org.freedesktop.FileManager1";
        let request = (vec![url.as_str()], "");
        tauri::async_runtime::block_on(async {
            let bus = zbus::Connection::session().await?;
            bus.call_method(Some(name), "/org/freedesktop/FileManager1", Some(name), "ShowItems", &request).await
        })
        .is_ok()
    }

    /// Called in the running app with the arguments and the folder of a second start.
    type SecondStart = std::sync::Arc<dyn Fn(Vec<String>, String) + Send + Sync>;

    struct RunningApp(SecondStart);

    #[zbus::interface(name = "org.SingleInstance.DBus")]
    impl RunningApp {
        /// `&mut` takes one second start at a time. It opens windows and reads files, so it
        /// runs on a thread that may wait.
        async fn execute_callback(&mut self, argv: Vec<String>, cwd: String) {
            let second_start = self.0.clone();
            let _ = tauri::async_runtime::spawn_blocking(move || second_start(argv, cwd)).await;
        }
    }

    /// Keeps the app's name on the session bus for as long as the app runs.
    struct BusName(#[allow(dead_code)] zbus::Connection);

    /// Keep one running app: a second start hands over its arguments and ends. Our own instead
    /// of tauri-plugin-single-instance, which on Linux needs a zbus with a known flaw.
    /// Without a session bus the app starts normally.
    pub fn single_instance<R: tauri::Runtime>(
        second_start: impl Fn(&tauri::AppHandle<R>, Vec<String>, String) + Send + Sync + 'static,
    ) -> tauri::plugin::TauriPlugin<R> {
        use tauri::Manager;
        tauri::plugin::Builder::new("linux-single-instance")
            .setup(move |app, _| {
                let name = format!("{}.SingleInstance", app.config().identifier);
                let path = format!("/{}", name.replace('.', "/").replace('-', "_"));
                let handle = app.clone();
                let running = RunningApp(std::sync::Arc::new(move |argv, cwd| second_start(&handle, argv, cwd)));
                let claim = zbus::connection::Builder::session()
                    .serve_at(path.as_str(), running)
                    .name(name.as_str())
                    .replace_existing_names(false)
                    .allow_name_replacements(false);
                match tauri::async_runtime::block_on(claim.build()) {
                    Ok(bus) => {
                        app.manage(BusName(bus));
                    }
                    Err(zbus::Error::NameTaken) => {
                        let argv: Vec<String> =
                            std::env::args_os().map(|argument| argument.to_string_lossy().into_owned()).collect();
                        let folder = super::launch_folder().or_else(|| std::env::current_dir().ok()).unwrap_or_default();
                        let request = (argv, folder.to_string_lossy());
                        let handed_over = tauri::async_runtime::block_on(async {
                            let bus = zbus::Connection::session().await?;
                            let service = Some("org.SingleInstance.DBus");
                            bus.call_method(Some(name.as_str()), path.as_str(), service, "ExecuteCallback", &request).await
                        });
                        match handed_over {
                            Ok(_) => {
                                app.cleanup_before_exit();
                                std::process::exit(0);
                            }
                            // It was just closing: this start takes over and opens the files.
                            Err(error) => eprintln!("The running copy of EditFiles did not answer: {error}"),
                        }
                    }
                    Err(error) => eprintln!("EditFiles cannot look for a running copy: {error}"),
                }
                Ok(())
            })
            .build()
    }

    /// Let every window use the clipboard, as in the Mac app. WebKitGTK refuses Paste and
    /// New from Clipboard unless this is on, and the window config has no key for it.
    pub fn webview_settings<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
        tauri::plugin::Builder::new("linux-webview")
            .on_webview_ready(|webview| {
                let _ = webview.with_webview(|platform| {
                    use webkit2gtk::{SettingsExt, WebViewExt};
                    if let Some(settings) = platform.inner().settings() {
                        settings.set_javascript_can_access_clipboard(true);
                    }
                });
            })
            .build()
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn host_programs_do_not_see_the_appimage() {
            let appdir = Path::new("/tmp/.mount_EditFiles");
            let clean = |value: &str| outside_appimage(OsStr::new(value), appdir);
            assert_eq!(clean("/tmp/.mount_EditFiles/usr/lib"), None);
            assert_eq!(clean("/tmp/.mount_EditFiles/usr/share:/usr/share::"), Some("/usr/share".into()));
            assert_eq!(clean("/usr/bin:/bin"), Some("/usr/bin:/bin".into()));
            // Not a list of paths: left exactly as it was.
            assert_eq!(clean("unix:path=/run/user/1000/bus"), Some("unix:path=/run/user/1000/bus".into()));
        }
    }
}

#[cfg(target_os = "linux")]
pub use desktop::{run_host_program, show_in_file_manager, single_instance, webview_settings};
