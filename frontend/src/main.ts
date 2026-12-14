import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import { provideTauriApp } from './services/tauriApp.js'

const app = createApp(App)
provideTauriApp(app)
app.mount('#app')
