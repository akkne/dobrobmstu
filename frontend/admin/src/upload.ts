import { asError, type Locale, type News } from "./contracts";

export function uploadFile(url: string, file: File, revision: number, locale: Locale,
  signal: AbortSignal, progress: (value: number) => void): Promise<News> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }

    request.open("POST", url);
    request.setRequestHeader("If-Match", '"' + revision + '"');
    request.setRequestHeader("Accept-Language", locale);
    request.responseType = "json";
    request.timeout = 9 * 60 * 1000;
    request.upload.onprogress = event => {
      if (event.lengthComputable) progress(Math.min(99, Math.floor(100 * event.loaded / event.total)));
    };
    request.onload = () => {
      if (request.status === 201) resolve(request.response as News);
      else reject(asError(request.status, request.response));
    };
    request.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    request.onerror = request.ontimeout = () => reject(asError(503, null));
    request.onloadend = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort, { once: true });
    const data = new FormData();
    data.append("file", file);
    request.send(data);
  });
}
