// Shared HTTP client for utils/ai/api.js + utils/media/api.js: one
// axios setup (memory caps + UA); axios is already loaded, no extra cost.
const axios = require('axios');
const { maxMediaBytes, configureAxiosMemoryLimits } = require('./runtime/memory');
configureAxiosMemoryLimits(axios);

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
const api = axios.create({
  timeout: 30000,
  maxContentLength: maxMediaBytes(),
  maxBodyLength: maxMediaBytes(),
  headers: { 'User-Agent': USER_AGENT },
});

const safeErrorMessage = (error) => {
  const message = typeof error === 'string'
    ? error
    : error?.message || error?.code || 'Unknown error';
  return String(message)
    .replace(/file:\/\/\/[^\s"'<>)]*/gi, '[local path]')
    .replace(/\/(?:root|home|tmp|var|workspace|app|mnt|opt|usr|srv|run|etc)\/[^\s"'<>)]*/gi, '[local path]')
    .replace(/[A-Za-z]:\\[^\s"'<>)]*/g, '[local path]')
    .slice(0, 240);
};

module.exports = { axios, api, USER_AGENT, safeErrorMessage };
