const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');

puppeteer.use(StealthPlugin());


(async () => {
	const browser = await puppeteer.launch({ headless: false });
	try {
		const page = await browser.newPage();
		await page.goto('https://internshala.com', { waitUntil: 'networkidle2' });
		console.log('Waiting for 2 minutes...');
		await new Promise(res => setTimeout(res, 2 * 60 * 1000));
		if (!page.isClosed()) {
			const cookies = await page.cookies();
			const fs = require('fs');
			fs.writeFileSync('cookies.json', JSON.stringify(cookies, null, 2));
			console.log('Extracted cookies saved to cookies.json');
		} else {
			console.log('Page was closed before cookies could be extracted.');
		}
	} catch (err) {
		console.error('Error extracting cookies:', err.message);
	} finally {
		await browser.close();
	}
})();
