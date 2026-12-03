import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './assets/main.css'
import { loadLegalPages } from './legal'

loadLegalPages()

// The public pages arrive already rendered (build/prerender.js): the app replaces that HTML once
// the page's code is loaded, so it stays on screen meanwhile instead of a blank page
const app = createApp(App).use(router)
router.isReady().then(() => app.mount('#app'))
