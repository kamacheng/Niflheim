'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const srcDir = path.join(__dirname, '../../src');

function stripExport(code) {
  return code.replace(/^module\.exports = [^\n;]+;\r?\n?/m, '');
}

function loadPlugin(context) {
  const bundle = [
    stripExport(fs.readFileSync(path.join(srcDir, 'workspace-helpers.js'), 'utf8')),
    stripExport(fs.readFileSync(path.join(srcDir, 'sidebar-controller.js'), 'utf8')),
    fs.readFileSync(path.join(srcDir, 'plugin.js'), 'utf8')
  ].join('\n');
  vm.runInNewContext(bundle, context);
  return context.module.exports;
}

module.exports = loadPlugin;
