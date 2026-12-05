const value = process.env.TEST_DATABASE_URL;
if (!value)
  throw new Error('Local TEST_DATABASE_URL is required for theme-preview integration tests.');
const url = new URL(value);
if (
  !['127.0.0.1', 'localhost', '::1', '[::1]'].includes(url.hostname) ||
  !/^wanasatna_theme_preview_test_[a-z0-9_]+$/.test(decodeURIComponent(url.pathname.slice(1)))
) {
  throw new Error('Theme-preview integration tests require an isolated localhost test database.');
}
