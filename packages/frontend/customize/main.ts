import { createApp } from 'vue'
import App from './App.vue'
import { dirty } from './store'
import '../shared/base.css'

// Closing the tab with unsaved edits asks first
window.addEventListener('beforeunload', e => {
  if (dirty.value) e.preventDefault()
})

createApp(App).mount('#app')
