// Browsers only allow fullscreen from a user gesture (click / key), never on page load.
export const isFullscreen = () => !!document.fullscreenElement
export const enterFullscreen = () => { if (!document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => { /* blocked: ignore */ }) }
export const exitFullscreen = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => { /* */ }) }
