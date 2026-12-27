//! Printing a PDF (docs/LARGE_FILES_PLAN.md 3.2 and 2.2).
//!
//! The system prints the real file, as vectors, so there is no page cap and no rasterizing:
//! PDFKit on macOS, the desktop's print service (xdg-desktop-portal) on Linux. Where neither
//! is there, `print_pdf_file` answers false and the viewer prints its own page images.

use std::path::{Path, PathBuf};

#[cfg(target_os = "macos")]
fn print_on_main(path: &Path, title: Option<&str>) -> Result<(), String> {
    use objc2::AnyThread;
    use objc2::MainThreadMarker;
    use objc2_app_kit::NSPrintInfo;
    use objc2_foundation::{NSString, NSURL};
    use objc2_pdf_kit::{PDFDocument, PDFPrintScalingMode};

    let marker = MainThreadMarker::new()
        .ok_or_else(|| "The print panel must open on the main thread.".to_string())?;
    let path_string = NSString::from_str(&path.to_string_lossy());
    let url = NSURL::fileURLWithPath(&path_string);
    // SAFETY: `PDFDocument` is created and used on the main thread, and `url` outlives the
    // initializer call.
    let document = unsafe { PDFDocument::initWithURL(PDFDocument::alloc(), &url) }
        .ok_or_else(|| "This PDF could not be read for printing.".to_string())?;
    let print_info = NSPrintInfo::sharedPrintInfo();
    // SAFETY: the document and print info are live, and this runs on the main thread.
    let operation = unsafe {
        document.printOperationForPrintInfo_scalingMode_autoRotate(
            Some(&print_info),
            PDFPrintScalingMode::PageScaleToFit,
            true,
            marker,
        )
    }
    .ok_or_else(|| "The print panel could not be prepared.".to_string())?;
    if let Some(title) = title {
        operation.setJobTitle(Some(&NSString::from_str(title)));
    }
    // This is the system print panel for the real document; cancelling it is not a failure.
    operation.runOperation();
    Ok(())
}

/// Hand the PDF to the desktop's own print dialog and wait until it is closed. False when
/// this desktop has no print service.
#[cfg(target_os = "linux")]
async fn print_through_desktop(path: &Path, title: &str) -> Result<bool, String> {
    use std::collections::HashMap;
    use futures_util::{StreamExt, future::{Either, select}};
    use zbus::{Connection, Fd, OwnedVariant, Proxy, Variant};

    const SERVICE: &str = "org.freedesktop.portal.Desktop";
    const FAILED: &str = "This PDF could not be printed.";
    static REQUESTS: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

    let Ok(bus) = Connection::session().await else {
        return Ok(false);
    };
    let sender = bus.unique_name().map(|name| name.trim_start_matches(':').replace('.', "_"));
    let Some(sender) = sender else {
        return Ok(false);
    };
    let count = REQUESTS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let token = format!("editfiles_{}_{count}", std::process::id());
    let request = format!("/org/freedesktop/portal/desktop/request/{sender}/{token}");
    // Listen before asking, or a quick answer is missed.
    let Ok(request) = Proxy::new(&bus, SERVICE, request, "org.freedesktop.portal.Request").await else {
        return Ok(false);
    };
    let Ok(mut answers) = request.receive_signal("Response").await else {
        return Ok(false);
    };
    let Ok(owners) = request.receive_owner_changed().await else {
        return Ok(false);
    };

    let file = std::fs::File::open(path).map_err(|_| "This PDF could not be read for printing.".to_string())?;
    let options = HashMap::from([("handle_token", Variant::from(token.as_str()))]);
    let question = ("", title, Fd::from(&file), options);
    let asked = bus.call_method(
        Some(SERVICE),
        "/org/freedesktop/portal/desktop",
        Some("org.freedesktop.portal.Print"),
        "Print",
        &question,
    );
    if asked.await.is_err() {
        return Ok(false);
    }
    // The print service can stop while its dialog is open; its answer then never comes.
    let stopped = std::pin::pin!(owners.filter(|owner| std::future::ready(owner.is_none())));
    let answer = match select(answers.next(), stopped.into_future()).await {
        Either::Left((answer, _)) => answer.ok_or(FAILED)?,
        Either::Right(_) => return Err(FAILED.into()),
    };
    let (code, _): (u32, HashMap<String, OwnedVariant>) = answer.body().deserialize().map_err(|_| FAILED)?;
    // 0: sent to the printer. 1: cancelled in the dialog, which is not a failure.
    if code > 1 { Err(FAILED.into()) } else { Ok(true) }
}

/// Print the file with the system's print dialog. Answers false when this system has none
/// for PDF files.
#[tauri::command]
pub async fn print_pdf_file(
    app: tauri::AppHandle,
    path: String,
    title: Option<String>,
    job: Option<String>,
) -> Result<bool, String> {
    let job = crate::jobs::Job::start(&app, job, None)?;
    let target: PathBuf = crate::documents::canonical_pdf(Path::new(&path))?;
    let title = title
        .map(|title| title.trim().to_string())
        .filter(|title| !title.is_empty())
        .or_else(|| {
            target
                .file_name()
                .and_then(|name| name.to_str())
                .map(|name| name.to_string())
        });
    job.started(None);
    job.check()?;

    #[cfg(target_os = "macos")]
    {
        let (sender, receiver) = std::sync::mpsc::channel();
        let printing_path = target.clone();
        app.run_on_main_thread(move || {
            let _ = sender.send(print_on_main(&printing_path, title.as_deref()));
        })
        .map_err(|_| "The print panel could not open.".to_string())?;
        tauri::async_runtime::spawn_blocking(move || {
            job.run(|_job| {
                receiver
                    .recv()
                    .map_err(|_| "The print panel could not open.".to_string())?
                    .map(|()| true)
            })
        })
        .await
        .map_err(|_| "Printing stopped unexpectedly.".to_string())?
    }

    #[cfg(target_os = "linux")]
    {
        let title = title.unwrap_or_else(|| "PDF".into());
        tauri::async_runtime::spawn_blocking(move || {
            job.run(|_job| tauri::async_runtime::block_on(print_through_desktop(&target, &title)))
        })
            .await
            .map_err(|_| "Printing stopped unexpectedly.".to_string())?
    }

    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        let _ = title;
        job.finish();
        Ok(false)
    }
}
