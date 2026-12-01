'use strict';
const path = require('path');

// Local files are loaded by absolute path: the resource folder is not the process working directory.
const root = GetResourcePath(GetCurrentResourceName()); // eslint-disable-line no-undef
const { createFx } = require(path.join(root, 'server', 'fx.js'));
const { createApp } = require(path.join(root, 'server', 'app.js'));

createApp(createFx()).start();
