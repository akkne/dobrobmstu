// Bundled demonstration documents from frontend/lks/src/lib/domain.
export function buildStudentGuidePdf(): string {
  const text = [
    "BT /F1 23 Tf 56 760 Td (Potok - Student guide) Tj",
    "/F1 12 Tf 0 -45 Td (1. Find your class in Calendar.) Tj",
    "0 -25 Td (2. Add deadlines and mark completed tasks in Study.) Tj",
    "0 -25 Td (3. Review suggested time blocks before adding them to Calendar.) Tj",
    "0 -38 Td (Offline demonstration. Times are shown in Moscow time.) Tj ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  return `${pdf}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

export const ASSIGNMENT_DOCX_BASE64 =
  "UEsDBBQAAAAIAAAAiV340OLv3wAAAGwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbJWQu1LDMBBF+3yFRi1jyVAwTMZ2Ch4lUI" +
  "QP2JHWtga9RquE8PesHZKCjlJzz96j3W53Cl4csZBLsZe3qpUCo0nWxamXH/uX5kHuhk23/85IgtlIvZxrzVutycwYgFTKGDkZ" +
  "UwlQ+VkmncF8woT6rm3vtUmxYqxNXTrksBGie8IRDr6K5xMnZ3VBT1I8ntlF10vI2TsDlXN9jPaPqPmVKJ5cGZpdphsGpF4lb7" +
  "xWcRbFO5T6CoEb9VcqVttkDoEtamH/pUzj6Axe55e2XJJBIr5X8OqaBHDx8pVOr9cbfgBQSwMEFAAAAAgAAACJXTzDyG+oAAAA" +
  "HQEAAAsAAABfcmVscy8ucmVsc42POw7CMBBE+5zC2p5sQoEQwkmDkNKicADL3jgR8Ue2+d0eFxQEUVDu7Mwbzb59mJndKMTJWQ" +
  "51WQEjK52arOZw7o+rLbRNsT/RLFK2xHHykeWMjRzGlPwOMcqRjIil82TzZ3DBiJTPoNELeRGacF1VGwyfDGgKxhZY1ikOoVM1" +
  "sP7p6R+8G4ZJ0sHJqyGbfrR8OTJZBE2Jw90FheotlxkLmFfiYmbzAlBLAwQUAAAACAAAAIld1nQ3tdYBAAAWAwAAEQAAAHdvcm" +
  "QvZG9jdW1lbnQueG1sjVLNbtNAEL73KUZ7J5s0JQpR7V4QNyRE4QEce2Jb8u5au0tMOaVwAIkjSBx5BSuq1dCSVOIJ1q/AkzBr" +
  "J/QCUg87O3/7zew3c3r2VhSwRG1yJQM2GgwZoIxVkss0YK9fPXs0ZWBsJJOoUBIDdoGGnYVHp9UsUfEbgdICIUgzqwKWWVvOOD" +
  "dxhiIyA1WipNhCaRFZMnXKK6WTUqsYjaECouDHw+GEiyiXLDwCINS5Si682hllSEJ34kV3zbmX5h1Us2VUBGx8zMjD/8Zt6L65" +
  "2l3R2bqNa8DdQHvpGveTrK2r21X7ATico8hlpCGiNlLpP+ExbI/UyfIfPRD4d7dz6/a927Urt6G78ehrcv5oL8lcuxrcHcUaaq" +
  "Fxtz4b3Aa8p/20f+Gu+w7bjxQZ/159eUwp7ppapfQt4d3R0xtKrQcP6+olLnOswGYIxG2J2uZoQC2gyEVuDdDwwKhi2YXnBQqz" +
  "L7vQSnTPpLJoHljNc+AZIGZ/UdNfO3J3dGr/O88Lfe+2/Uw0P0WhgGaPOo8K8394g7Ht51em5362tEuj0ZPhhJGekT6ZjqeM9w" +
  "nPaW4EpEryn5wMfYrO08zem3NlrRL3doGLQ7Rfln09v3D8sHFeO2x0+AdQSwECFAMUAAAACAAAAIld+NDi798AAABsAQAAEwAA" +
  "AAAAAAAAAAAAgAEAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUAxQAAAAIAAAAiV08w8hvqAAAAB0BAAALAAAAAAAAAAAAAA" +
  "CAARABAABfcmVscy8ucmVsc1BLAQIUAxQAAAAIAAAAiV3WdDe11gEAABYDAAARAAAAAAAAAAAAAACAAeEBAAB3b3JkL2RvY3Vt" +
  "ZW50LnhtbFBLBQYAAAAAAwADALkAAADmAwAAAAA=";
