import qrcode from 'qrcode-generator';

// A QR code as one line to draw: `size` squares a side, the dark ones joined
// into strips along each row. It is worked out here, on the phone, so whatever
// is in it goes to nobody.
export function qrPath(text) {
  // The smallest size it fits in; M still reads with about a seventh of it
  // covered by a reflection.
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  let path = '';
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let wide = 0;
      while (x + wide < size && code.isDark(y, x + wide)) wide += 1;
      if (wide) path += `M${x} ${y}h${wide}v1h-${wide}z`;
      x += wide;
    }
  }
  return { size, path };
}
