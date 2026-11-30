// Public settings for WebDesks Fitness (webdesks.app/fitness/).
//
// Same values as /supabase-config.js: the fitness app uses the main WebDesks
// accounts and session. Read from there when present so the two can't drift.
// NEVER put the service_role key here.
(() => {
    const main = window.WEBDESKS_SUPABASE || {};
    window.WDFIT_CONFIG = {
        supabaseUrl: main.url || '',
        anonKey: main.anonKey || ''
    };
})();
