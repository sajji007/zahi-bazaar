/** Runs before the first paint, so a dark phone never flashes white. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem('zb_theme'),w=/^\\/(admin|seller|rider)(\\/|$)/.test(location.pathname);document.documentElement.dataset.theme=!w&&(t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches))?'dark':'light'}catch(e){}`;
