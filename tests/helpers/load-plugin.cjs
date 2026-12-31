'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const srcDir = path.join(__dirname, '../../src');

function stripExport(code) {
  return code.replace(/^module\.exports = [^\n;]+;\r?\n?/m, '');
}

function loadPlugin(context) {
  const parts = [];
  if (!context.NiflheimI18n) parts.push(stripExport(fs.readFileSync(path.join(srcDir, 'i18n.js'), 'utf8')));
  if (!context.countFocusWords) context.countFocusWords = require(path.join(srcDir, 'focus-mode.js')).countFocusWords;
  parts.push(
    stripExport(fs.readFileSync(path.join(srcDir, 'workspace-helpers.js'), 'utf8')),
    stripExport(fs.readFileSync(path.join(srcDir, 'sidebar-controller.js'), 'utf8')),
    fs.readFileSync(path.join(srcDir, 'plugin.js'), 'utf8')
  );
  vm.runInNewContext(parts.join('\n'), context);
  return context.module.exports;
}

module.exports = loadPlugin;
