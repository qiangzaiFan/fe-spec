module.exports = {
  plugins: ['@qiangzaifan/encode'],
  rules: {
    '@qiangzaifan/encode/no-http-url': 'warn',
    '@qiangzaifan/encode/no-secret-info': 'error',
  },
};
