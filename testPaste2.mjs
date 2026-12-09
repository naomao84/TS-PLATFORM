import { JSDOM } from "jsdom";
const html = `
<table>
 <tr>
  <td>Level 1</td>
  <td>Level
      2</td>
  <td>Level<br>3</td>
 </tr>
</table>
`;
const dom = new JSDOM(html);
const doc = dom.window.document;

function traverse(node, inheritedStyles) {
  let plainText = "";
  function walk(n) {
    if (n.nodeType === 3) {
      let text = n.textContent || "";
      // Strip newlines/tabs from formatting, collapse multiple spaces
      text = text.replace(/[\r\n\t]+/g, " ");
      plainText += text;
    } else if (n.nodeType === 1) {
      if (n.tagName === "BR") {
        plainText += "\n";
      } else {
        n.childNodes.forEach(walk);
      }
    }
  }
  walk(node);
  return plainText.trim();
}

const tds = doc.querySelectorAll("td");
tds.forEach(td => console.log("Extracted:", JSON.stringify(traverse(td))));
