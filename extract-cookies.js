const { launchBrowser } = require('./internshala');
const { join } = require('node:path');

(async () => {
	const browser = await launchBrowser({ headless: false });
	try {
		const page = await browser.newPage();
		await page.goto('https://internshala.com', { waitUntil: 'networkidle2' });
		console.log('Waiting for 2 minutes...');
		await new Promise(res => setTimeout(res, 2 * 60 * 1000));
		if (!page.isClosed()) {
			const cookies = await page.cookies();
			const fs = require('fs');
			fs.writeFileSync(join(__dirname, 'cookies.json'), JSON.stringify(cookies, null, 2), { mode: 0o600 });
			console.log('Extracted cookies saved to cookies.json');
		} else {
			console.log('Page was closed before cookies could be extracted.');
		}
	} catch (err) {
		console.error('Error extracting cookies:', err.message);
	} finally {
		await browser.close();
	}
})().catch((error) => {
	console.error(error.message);
	process.exitCode = 1;
});
