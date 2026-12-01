const fs = require('fs');
const path = require('path');

const routesDir = path.join(__dirname, 'server', 'routes');

function scanDir(dir) {
    let results = [];
    const files = fs.readdirSync(dir);
    for (const file of files) {
        const fullPath = path.join(dir, file);
        if (fs.statSync(fullPath).isDirectory()) {
            results = results.concat(scanDir(fullPath));
        } else if (fullPath.endsWith('.js')) {
            results.push(fullPath);
        }
    }
    return results;
}

const files = scanDir(routesDir);

for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n');
    let currentRoute = null;
    let hasOrgCheck = false;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const routeMatch = line.match(/router\.(get|post|put|delete)\(['"]([^'"]+)['"]/);
        if (routeMatch) {
            if (currentRoute && !hasOrgCheck) {
                console.log(`[WARNING] ${path.relative(routesDir, file)} - ${currentRoute.method.toUpperCase()} ${currentRoute.path} might be missing org check`);
            }
            currentRoute = { method: routeMatch[1], path: routeMatch[2] };
            hasOrgCheck = false;
        }

        if (currentRoute) {
            if (line.includes('org_id') || line.includes('requireMessAccess') || line.includes('requireOrderAccess') || line.includes('requireKotAccess') || line.includes('requireTableAccess') || line.includes('getScopedMessIds') || line.includes('requireDishAccess')) {
                hasOrgCheck = true;
            }
        }
    }
    if (currentRoute && !hasOrgCheck) {
        console.log(`[WARNING] ${path.relative(routesDir, file)} - ${currentRoute.method.toUpperCase()} ${currentRoute.path} might be missing org check`);
    }
}
