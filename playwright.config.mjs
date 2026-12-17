import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir:'./tests/browser',
  use:{ baseURL:'http://127.0.0.1:4317',channel:process.env.PLAYWRIGHT_CHANNEL || undefined },
  projects:[
    { name:'Desktop',use:{...devices['Desktop Chrome']} },
    { name:'Mobile',use:{...devices['Pixel 7']} },
  ],
  webServer:{
    command:'node --import tsx backend/src/server.ts',
    url:'http://127.0.0.1:4317/api/health',
    env:{PORT:'4317',HOST:'127.0.0.1',SUPABASE_URL:'',SUPABASE_PUBLISHABLE_KEY:'',DATABASE_URL:''},
    reuseExistingServer:false,
  },
});
