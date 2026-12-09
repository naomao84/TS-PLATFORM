import { JSDOM } from "jsdom";
const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office"
xmlns:x="urn:schemas-microsoft-com:office:excel"
xmlns="http://www.w3.org/TR/REC-html40">
<head>
</head>
<body>
<!--StartFragment-->
 <table border=0 cellpadding=0 cellspacing=0 width=131 style='border-collapse:
 collapse;width:98pt'>
 <colgroup><col width=131 style='mso-width-source:userset;mso-width-alt:4181;width:98pt'>
 </colgroup>
 <tr height=40 style='height:30.0pt'>
  <td height=40 class=xl65 width=131 style='height:30.0pt;width:98pt'>Line 1<br>
    Line 2</td>
 </tr>
</table>
<!--EndFragment-->
</body>
</html>`;
const dom = new JSDOM(html);
const doc = dom.window.document;

function traverse(node) {
  if (node.nodeType === 3) {
    console.log("Text node:", JSON.stringify(node.textContent));
  } else if (node.nodeType === 1) {
    console.log("Element node:", node.tagName);
    node.childNodes.forEach(traverse);
  }
}
const td = doc.querySelector("td");
traverse(td);
