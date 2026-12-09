import { JSDOM } from "jsdom";

const html = `
<table>
  <tr>
    <td>Level
    1</td>
    <td>
      Multi
      Line
    </td>
  </tr>
</table>
`;

const dom = new JSDOM(html);
const doc = dom.window.document;

function traverse(node: any) {
  if (node.nodeType === 3) {
    console.log("Text node:", JSON.stringify(node.textContent));
  } else if (node.nodeType === 1) {
    node.childNodes.forEach(traverse);
  }
}
const td = doc.querySelector("td");
traverse(td);
