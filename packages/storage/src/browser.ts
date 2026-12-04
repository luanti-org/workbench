export function downloadTextFile(
	filename: string,
	content: string,
	mimeType = 'application/json;charset=utf-8',
): void {
	const blob = new Blob([content], { type: mimeType });
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	document.body.append(link);
	link.click();
	link.remove();
	// Revoke after click settles so Safari/Firefox finish starting the download.
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}
