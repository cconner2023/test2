import { ZXingStringEncoding } from '@zxing/library'

ZXingStringEncoding.customDecoder = (bytes, encodingName) => {
  if (encodingName !== 'ISO-8859-1') return new TextDecoder(encodingName).decode(bytes)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return s
}
