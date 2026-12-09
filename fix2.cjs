const fs = require('fs');
let content = fs.readFileSync('src/components/CEDashboard.tsx', 'utf-8');

// The fragments look like:
//        reader.readAsText(file);
//    e.target.value = "";
//  };
content = content.replace(/[ \t]*reader\.readAsText\(file\);\n[ \t]*e\.target\.value = "";\n[ \t]*\};\n/g, "");

fs.writeFileSync('src/components/CEDashboard.tsx', content, 'utf-8');
