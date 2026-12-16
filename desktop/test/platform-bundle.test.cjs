'use strict';
const test=require('node:test'); const assert=require('node:assert/strict'); const path=require('node:path');
const {resolveAsset}=require('../src/platform-bundle.cjs');
const root=path.resolve('sample-site'), base='https://winningedge24.github.io/tsc-tools/';
test('bundled workspace root, nested pages and cache busting',()=>{
  assert.equal(resolveAsset(root,base+'#dashboard').relative,'index.html');
  assert.equal(resolveAsset(root,base+'backtest/?v=2').relative,'backtest/index.html');
  assert.equal(resolveAsset(root,base+'assets/site.css?v=19').type,'text/css; charset=utf-8');
  assert.equal(resolveAsset(root,base+'news/data/news.json').live,true);
});
test('refuse private or escaping paths; preserve external APIs',()=>{
  assert.equal(resolveAsset(root,base+'desktop/package.json').denied,true);
  assert.equal(resolveAsset(root,base+'assets/%2e%2e%2fdesktop/package.json').denied,true);
  assert.equal(resolveAsset(root,base+'assets/%5c..%5csecret.txt').denied,true);
  assert.equal(resolveAsset(root,'https://uerrtweedpjnputjvjub.supabase.co/auth/v1/token'),null);
  assert.equal(resolveAsset(root,'https://example.org/tsc-tools/index.html'),null);
});