const styleAttr1 = "padding-left: 15.0pt;";
const styleAttr2 = "padding-left:30px;";
const styleAttr3 = "text-indent: 1em;";
const styleAttr4 = "padding-left: 2rem;";

const rx = /padding-left:\s*([\d.]+)(px|pt|em|rem)/i;
console.log(styleAttr1.match(rx));
