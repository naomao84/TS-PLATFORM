import { JSDOM } from "jsdom";
const html = `
<table border=0 cellpadding=0 cellspacing=0 width=131 style='border-collapse:
 collapse;width:98pt'>
 <colgroup><col width=131 style='mso-width-source:userset;mso-width-alt:4181;width:98pt'>
 </colgroup>
 <tr height=40 style='height:30.0pt'>
  <td height=40 class=xl65 width=131 style='height:30.0pt;width:98pt'>Line 1<br>
    Line 2</td>
 </tr>
</table>
`;
const dom = new JSDOM(html);
const doc = dom.window.document;

function traverse(node) {
  let plainText = "";
  function walk(n) {
    if (n.nodeType === 3) {
      let text = n.textContent || "";
      text = text.replace(/[\r\n\t]+/g, ""); // Strip formatting newlines/tabs
      text = text.replace(/\u00a0/g, " ");
      plainText += text;
    } else if (n.nodeType === 1) {
      if (n.tagName === "BR") plainText += "\n";
      else n.childNodes.forEach(walk);
    }
  }
  walk(node);
  return plainText;
}

const tds = doc.querySelectorAll("td");
tds.forEach(td => console.log("Result:", JSON.stringify(traverse(td))));
