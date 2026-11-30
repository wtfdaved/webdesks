// Public settings for WebDesks Fitness.
//
// The fitness app is deployed twice from this folder: inside the main site
// (webdesks.app/fitness/) and as its own Cloudflare Pages project
// (fitness.webdesks.app, root directory `fitness`). The second one can't see
// the main site's /supabase-config.js, so the same public values live here.
// Keep them in step with /supabase-config.js. NEVER put the service_role key here.
window.WDFIT_CONFIG = {
    supabaseUrl: 'https://aggqjzjmiyrbrnuenhvu.supabase.co',
    anonKey: 'sb_publishable__5MG26x9Lwgvoe9XOfATPA_WO_LPnSF',
    // Same as WEBDESKS_SUPABASE.emailEnabled: while false, "Forgot password"
    // is hidden and new accounts work at once (Confirm email is off).
    emailEnabled: false,
    mainSite: 'https://webdesks.app',
    canonical: 'https://fitness.webdesks.app/'
};
