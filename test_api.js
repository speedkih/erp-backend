const http = require('http');

const userId = 4;
http.get(`http://localhost:8080/api/user/menus/${userId}`, (res) => {
    let data = '';
    res.on('data', (chunk) => { data += chunk; });
    res.on('end', () => {
        try {
            const json = JSON.parse(data);
            console.log("API Status:", res.statusCode);
            console.log("Item Count:", Array.isArray(json) ? json.length : "Not an array");
            if (Array.isArray(json) && json.length > 0) {
                console.log("First Item:", JSON.stringify(json[0], null, 2));
            } else {
                console.log("Full Response:", data);
            }
        } catch (e) {
            console.error("Parse Error:", e.message);
            console.error("Raw Data:", data);
        }
    });
}).on('error', (err) => {
    console.error("Request Error:", err.message);
});
