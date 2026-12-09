import { JSDOM } from "jsdom";
const html = `
<table>
 <tr>
  <td>Level 1</td>
  <td>Level<br>
    2</td>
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
      text = text.replace(/[\r\n\t]+/g, " ");
      text = text.replace(/ {2,}/g, " ");
      if (plainText === "" || plainText.endsWith("\n")) {
        text = text.replace(/^ /, "");
      }
      text = text.replace(/\u00a0/g, " ");
      plainText += text;
    } else if (n.nodeType === 1) {
      if (n.tagName === "BR") {
          // trim trailing space before adding newline?
          if (plainText.endsWith(" ")) plainText = plainText.slice(0, -1);
          plainText += "\n";
      }
      else n.childNodes.forEach(walk);
    }
  }
  walk(node);
  
  if (plainText.endsWith(" ")) plainText = plainText.slice(0, -1);
  return plainText;
}

const tds = doc.querySelectorAll("td");
tds.forEach(td => console.log("Result:", JSON.stringify(traverse(td))));
