const path = require('path');

const ROOT_DIR = process.env.LAMBDA_TASK_ROOT || __dirname;

function fromRoot(...segments) {
  return path.join(ROOT_DIR, ...segments);
}

module.exports = {
  ROOT_DIR,
  fromRoot
};
