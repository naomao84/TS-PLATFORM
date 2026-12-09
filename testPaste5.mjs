import { JSDOM } from "jsdom";
const html = `
<table>
 <tr>
  <td>Line 1<br>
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
      text = text.replace(/[\r\n\t ]+/g, " "); // collapse all whitespaces
      text = text.replace(/\u00a0/g, " ");
      plainText += text;
    } else if (n.nodeType === 1) {
      if (n.tagName === "BR") plainText += "\n";
      else n.childNodes.forEach(walk);
    }
  }
  walk(node);
  
  // Post-process plainText to remove spaces immediately after \n
  return plainText.replace(/\n /g, "\n").trim();
}

const tds = doc.querySelectorAll("td");
tds.forEach(td => console.log("Result:", JSON.stringify(traverse(td))));
