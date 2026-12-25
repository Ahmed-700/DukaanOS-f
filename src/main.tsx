import { initI18n } from './i18n';

// The chosen language's words (and the Urdu font) load first, so every screen, including
// lists defined at module level, renders in that language. English needs nothing extra.
void initI18n().then(() => import('./boot'));
