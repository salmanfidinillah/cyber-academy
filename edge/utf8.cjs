// Express 4's iconv-lite treats workerd as both browser and Node. Our JSON
// endpoints accept only UTF-8. Binary avatars go through express.raw().
const {StringDecoder} = require('node:string_decoder');
function encodingExists(name) { return /^utf-?8$/i.test(name); }
function getDecoder(name) {
  if (!encodingExists(name)) throw new Error("Encoding not recognized: " + name);
  return new StringDecoder("utf8");
}
module.exports = { encodingExists, getDecoder, decode: (data,name) => getDecoder(name).end(data) };
