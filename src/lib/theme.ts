/** Light is the default theme; a dark choice is remembered per browser. */
export const THEME_KEY = "lr-theme";

/** Runs inline in <head> before first paint so dark-mode users never see a flash of light. */
export const THEME_BOOT_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`;
