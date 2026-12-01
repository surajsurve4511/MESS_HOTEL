const fs = require('fs');
let css = fs.readFileSync('src/index.css', 'utf-8');

// The file has imports at the top
const importStatement = '@import "tailwindcss";\n';
css = css.replace('@import "tailwindcss";', '');

// Wrap everything else in @layer base
css = importStatement + '\n@layer base {\n' + css + '\n}\n';

fs.writeFileSync('src/index.css', css);
console.log('CSS fixed successfully!');
