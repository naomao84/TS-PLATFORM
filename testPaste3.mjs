import { JSDOM } from "jsdom";
const html = `
<table>
 <tr>
  <td>Level
  1</td>
 </tr>
</table>
`;
const dom = new JSDOM(html);
const doc = dom.window.document;
const td = doc.querySelector("td");
console.log("Raw:", JSON.stringify(td.textContent));
console.log("Replace \r\n\t empty:", JSON.stringify(td.textContent.replace(/[\r\n\t]+/g, "")));
console.log("Replace \r\n\t space:", JSON.stringify(td.textContent.replace(/[\r\n\t]+/g, " ")));
console.log("Replace space+ space:", JSON.stringify(td.textContent.replace(/[\r\n\t ]+/g, " ")));
