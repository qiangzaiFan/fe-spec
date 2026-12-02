module.exports = {
  plugins: ['encode'],
  rules: {
    'encode/no-http-url': 'warn',
    'encode/no-secret-info': 'error',
  },
};
