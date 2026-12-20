'use strict'

/**
 * Native button sender for junexbaileys.
 *
 * Drop-in replacement for `gifted-btns`: `sendButtons(sock, jid, payload, opts)`
 * and `sendInteractiveMessage(sock, jid, payload, opts)` now build a real
 * native-flow message (`nativeFlow`) with the library's own encoder, so there is
 * no second button implementation to keep in sync and no `gifted-btns`
 * dependency to install.
 *
 * Media (`image` / `video` / `document`) is supported as a header, in any form
 * the old helper took: a Buffer, `{ buffer, mimetype }`, `{ url }`,
 * `{ stream }`, or a bare file path / http(s) URL. The body goes in `caption`
 * (plain `text` is accepted and folded in), `title`/`subtitle` become the
 * header title, and the image survives even when there is no body at all.
 *
 * ONE clean caption: a payload carrying the same prose in both `text` and
 * `caption` (or a title/footer that is already a line of the body) is
 * collapsed to a single copy here, at the source — identical/contained
 * copies keep one, genuinely different text and caption are merged once
 * into the one caption/body slot so nothing is lost and nothing renders
 * twice. The central outgoing path (utils/outgoingPayload.js) dedupes
 * again after the common footer. `__keepFancy` payloads (menu) are built
 * exactly as before and never deduped.
 *
 * Accepted button rows, in the same payload shape the old helper took:
 *   { id: 'x', text: 'Label' }                          -> quick_reply
 *   { copy: 'text', text: 'Label' }                      -> cta_copy
 *   { url: 'https://…', text: 'Label' }                  -> cta_url
 *   { call: '+234…', text: 'Label' }                     -> cta_call
 *   { text: 'Menu', sections: [{ title, rows }] }        -> single_select
 *   { name: 'quick_reply', buttonParamsJson: '{…}' }     -> sent as-is
 *   { quickReplyButton: { displayText, id } }            -> quick_reply
 *   { urlButton: { displayText, url } }                  -> cta_url
 *   { callButton: { displayText, phoneNumber } }         -> cta_call
 * Rows may arrive as `buttons`, `interactiveButtons`, `nativeFlow` or
 * `templateButtons`; a top-level `sections` + `buttonText` list payload
 * becomes a single_select row. The display text may also be given inside
 * `buttonParamsJson.display_text`, exactly as before.
 */

const {
	mergeUniqueText,
	appearsAsBlock,
	containsText,
	dedupeRepeatedBlocks,
	normalizeForCompare,
	bodyAlreadyCredits,
} = require('./captionDedupe')

/** Row keys that mark an already-shaped native-flow row. */
const isRawRow = row => !!(row && typeof row === 'object' && row.name && row.buttonParamsJson)

/** Pull a display label out of a row, wherever the caller put it. */
const labelOf = row => {
	if (!row || typeof row !== 'object') return ''
	if (row.text || row.buttonText) return row.text || row.buttonText
	for (const field of ['quickReplyButton', 'urlButton', 'callButton']) {
		if (row[field]?.displayText) return row[field].displayText
	}
	if (isRawRow(row)) {
		try {
			const params = JSON.parse(row.buttonParamsJson)
			return params.display_text || params.text || params.title || ''
		} catch {
			return ''
		}
	}
	return ''
}

/** Normalise one row into what junexbaileys' `nativeFlow` expects. */
const toRow = row => {
	if (isRawRow(row)) return row
	if (typeof row === 'string') return { id: row, text: row }
	if (!row || typeof row !== 'object') return null

	// Template-button shapes: { quickReplyButton|urlButton|callButton: {…} }
	if (row.quickReplyButton) {
		const sub = row.quickReplyButton
		return { id: sub.id, text: sub.displayText || '' }
	}
	if (row.urlButton) {
		const sub = row.urlButton
		return { url: sub.url, text: sub.displayText || '' }
	}
	if (row.callButton) {
		const sub = row.callButton
		return { call: sub.phoneNumber || sub.call, text: sub.displayText || '' }
	}

	const text = row.text || row.buttonText || ''
	if (Array.isArray(row.sections)) return { text, sections: row.sections }
	if (row.copy != null) return { copy: row.copy, text, icon: row.icon, useWebview: row.useWebview }
	if (row.url != null) return { url: row.url, text, icon: row.icon, useWebview: row.useWebview }
	if (row.call != null) return { call: row.call, text, icon: row.icon }
	if (row.id != null) return { id: row.id, text, icon: row.icon }

	return null
}

/** Every row source a caller might use, plus a top-level list payload. */
const rowsOf = payload => {
	const raw =
		payload.interactiveButtons || payload.buttons || payload.nativeFlow || payload.templateButtons || []
	const rows = (Array.isArray(raw) ? raw : [raw]).map(toRow).filter(Boolean)
	if (Array.isArray(payload.sections) && payload.sections.length && !rows.some(row => row.sections)) {
		rows.push({ text: payload.buttonText || 'Select', sections: payload.sections })
	}
	return rows
}

const isKeepFancy = payload => payload.__keepFancy === true

/** Footer, unless it already renders inside the body or as the title. */
const footerFor = (payload, body, keepFancy) => {
	if (!payload.footer) return null
	if (keepFancy) return payload.footer
	if (body && (appearsAsBlock(body, payload.footer) || bodyAlreadyCredits(body, payload.footer))) return null
	if (
		payload.title &&
		normalizeForCompare(payload.title) === normalizeForCompare(payload.footer)
	) {
		return null
	}
	return payload.footer
}

/** Plain-text fallback so a failed button send still tells the user what to do. */
const fallbackText = (payload, rows) => {
	const keepFancy = isKeepFancy(payload)
	// One body: text and caption merged once, never both copies.
	let body = keepFancy
		? payload.text || payload.caption || ''
		: dedupeRepeatedBlocks(mergeUniqueText(payload.text || '', payload.caption || ''))
	if (payload.title && !(keepFancy ? body.includes(payload.title) : containsText(body, payload.title))) {
		body = `${payload.title}\n\n${body}`.trim()
	}
	const footer = footerFor(payload, body, keepFancy)
	if (footer && !containsText(body, footer) && !bodyAlreadyCredits(body, footer)) body = `${body}\n\n${footer}`.trim()

	const options = rows
		.map(labelOf)
		.filter(Boolean)
		.map((label, i) => `${i + 1}. ${label}`)
		.join('\n')

	// The numbered options are instructions, not a caption repeat —
	// unless the body already lists them verbatim.
	const parts = [body]
	if (options && !containsText(body, options)) parts.push(options)
	return parts.filter(Boolean).join('\n\n')
}

const buildContent = (payload, rows) => {
	const keepFancy = isKeepFancy(payload)
	// One body slot: identical text+caption keep one copy, different
	// text and caption are merged once — never two bodies.
	const body = keepFancy
		? payload.text || payload.caption || ''
		: dedupeRepeatedBlocks(mergeUniqueText(payload.text || '', payload.caption || ''))
	const content = { text: body }

	const footer = footerFor(payload, body, keepFancy)
	if (footer) content.footer = footer
	if (Array.isArray(payload.mentions) && payload.mentions.length) content.mentions = payload.mentions
	if (payload.contextInfo) content.contextInfo = payload.contextInfo
	if (rows.length) content.nativeFlow = rows

	// No media header on this path, so a title would be dropped by the encoder:
	// fold it into the body instead of losing it — unless it is already
	// in the body, which would render the same line twice.
	const headings = keepFancy
		? [payload.title]
		: [payload.title, payload.subtitle, payload.header?.title, payload.header?.subtitle]
	const folded = []
	for (const heading of headings) {
		if (!heading) continue
		const already = keepFancy
			? content.text.includes(heading)
			: containsText(content.text, heading) ||
				folded.some(earlier => normalizeForCompare(earlier) === normalizeForCompare(heading))
		if (!already) folded.push(heading)
	}
	if (folded.length) content.text = [...folded, content.text].filter(Boolean).join('\n\n').trim()

	return content
}

/**
 * Accept every media shape a caller might pass, in the forms gifted-btns took:
 * a Buffer, `{ buffer, mimetype }`, `{ url }`, `{ stream }`, or a bare file path
 * / http(s) URL string. The encoder only understands Buffer / `{ stream }` /
 * `{ url }`, so `{ buffer }` is unwrapped and a bare string is wrapped as `url`.
 */
const normalizeUpload = media => {
	if (!media) return media
	if (Buffer.isBuffer(media)) return media
	if (typeof media === 'string') return { url: media }
	if (typeof media === 'object') {
		if (media.buffer) return media.buffer
		if ('stream' in media || 'url' in media) return media
	}
	return media
}

/**
 * Content for a media header, with the button rows attached.
 *
 * The encoder only builds an interactive header when `caption` is present and
 * `text` is not — `text` would win the body and the image would fall back to a
 * plain media message. So the body is folded into `caption`, and `text` is
 * never emitted alongside media. Text and caption that differ are merged
 * once into that single caption; identical copies keep one.
 *
 *   { image, text }        -> header(image) + body(text)
 *   { image, caption }     -> same
 *   { image, title, text } -> header(image, title) + body(text)
 */
const mediaContent = (payload, rows, kind) => {
	const keepFancy = isKeepFancy(payload)
	const media = payload[kind]
	const content = { [kind]: normalizeUpload(media) }

	const mimetype = payload.mimetype || (media && typeof media === 'object' ? media.mimetype : null)
	if (mimetype) content.mimetype = mimetype
	if (payload.fileName) content.fileName = payload.fileName
	if (payload.jpegThumbnail) content.jpegThumbnail = payload.jpegThumbnail
	if (payload.gifPlayback !== undefined) content.gifPlayback = payload.gifPlayback

	// Always emit `caption`, even empty: the encoder builds the header only when
	// the key exists, so an image with buttons but no body still keeps the image
	// as a header instead of silently dropping it.
	content.caption = keepFancy
		? payload.caption || payload.text || ''
		: dedupeRepeatedBlocks(mergeUniqueText(payload.caption || '', payload.text || ''))

	// Header title/subtitle are only rendered with a media header attached.
	// A title/subtitle that is already a line of the caption would render
	// twice (header + caption), so the caption copy is the one kept.
	const title = payload.title || payload.header?.title
	const subtitle = payload.subtitle || payload.header?.subtitle
	if (title && (keepFancy || !appearsAsBlock(content.caption, title))) content.title = title
	if (
		subtitle &&
		(keepFancy ||
			(!appearsAsBlock(content.caption, subtitle) &&
				normalizeForCompare(subtitle) !== normalizeForCompare(title || '')))
	) {
		content.subtitle = subtitle
	}

	const footer = footerFor(payload, content.caption, keepFancy)
	if (footer) content.footer = footer

	// Quoted replies, ad cards and mentions ride along on the media path too.
	if (payload.contextInfo) content.contextInfo = payload.contextInfo
	if (Array.isArray(payload.mentions) && payload.mentions.length) content.mentions = payload.mentions

	if (rows.length) content.nativeFlow = rows

	return content
}

const MEDIA_KINDS = ['image', 'video', 'document', 'audio', 'sticker']

/** No button rows: send the media (or plain text) rather than dropping the media. */
const plainContent = payload => {
	const keepFancy = isKeepFancy(payload)
	const kind = MEDIA_KINDS.find(candidate => payload[candidate]) || null
	if (!kind) {
		// Exempt payloads keep the original plain shape exactly.
		if (keepFancy) return { text: payload.caption || payload.text || '' }
		const body = dedupeRepeatedBlocks(
			mergeUniqueText(payload.text || '', payload.caption || ''),
		)
		const content = { text: body }
		if (payload.title && !containsText(body, payload.title)) {
			content.text = `${payload.title}\n\n${body}`.trim()
		}
		const footer = footerFor(payload, content.text, keepFancy)
		if (footer && !containsText(content.text, footer) && !bodyAlreadyCredits(content.text, footer)) {
			content.text = `${content.text}\n\n${footer}`.trim()
		}
		if (payload.contextInfo) content.contextInfo = payload.contextInfo
		if (Array.isArray(payload.mentions) && payload.mentions.length) content.mentions = payload.mentions
		return content
	}

	const media = payload[kind]
	const content = { [kind]: normalizeUpload(media) }
	const mimetype = payload.mimetype || (media && typeof media === 'object' ? media.mimetype : null)
	if (mimetype) content.mimetype = mimetype
	if (payload.fileName) content.fileName = payload.fileName
	if (payload.jpegThumbnail) content.jpegThumbnail = payload.jpegThumbnail
	if (payload.gifPlayback !== undefined) content.gifPlayback = payload.gifPlayback
	if (payload.ptt !== undefined) content.ptt = payload.ptt

	// A plain media message has no header/footer slot, so title and
	// footer join the ONE caption — each only if it is not already in
	// there. Text and caption that differ merge once; identical keep one.
	let caption
	if (keepFancy) {
		const body = payload.caption || payload.text || ''
		caption = [payload.title, body].filter(Boolean).join('\n\n')
	} else {
		caption = dedupeRepeatedBlocks(
			mergeUniqueText(payload.caption || '', payload.text || ''),
		)
		if (payload.title && !containsText(caption, payload.title)) {
			caption = [payload.title, caption].filter(Boolean).join('\n\n')
		}
		if (
			payload.footer &&
			!containsText(caption, payload.footer) &&
			!bodyAlreadyCredits(caption, payload.footer)
		) {
			caption = [caption, payload.footer].filter(Boolean).join('\n\n')
		}
	}
	if (caption) content.caption = caption

	if (payload.contextInfo) content.contextInfo = payload.contextInfo
	if (Array.isArray(payload.mentions) && payload.mentions.length) content.mentions = payload.mentions

	return content
}

const send = async (sock, jid, payload = {}, opts = {}) => {
	// Button labels, text and footer reach WhatsApp exactly as built.
	// Propagate __keepFancy onto the rebuilt content so index.js strips
	// the internal flag before sending; without this the rebuilt payload
	// would lose it and the flag could leak to Baileys.
	const keepFancy = isKeepFancy(payload)
	const rows = rowsOf(payload)
	const kind = ['image', 'video', 'document'].find(candidate => payload[candidate]) || null

	const content = kind ? mediaContent(payload, rows, kind) : buildContent(payload, rows)

	if (rows.length && !content.nativeFlow) content.nativeFlow = rows
	if (keepFancy) content.__keepFancy = true
	if (payload.__skipCommonFooter === true) content.__skipCommonFooter = true
	// The builders already placed the footer (once, and only if it is
	// not already in the caption/body) — re-adding it here would
	// resurrect a duplicate footer the dedupe just removed.
	if (Array.isArray(payload.mentions) && payload.mentions.length) content.mentions = payload.mentions

	try {
		if (!rows.length) {
			const plain = plainContent(payload)
			if (keepFancy) plain.__keepFancy = true
			if (payload.__skipCommonFooter === true) plain.__skipCommonFooter = true
			return await sock.sendMessage(jid, plain, opts)
		}

		return await sock.sendMessage(jid, content, opts)
	} catch (error) {
		// Buttons are optional decoration — never lose the message itself.
		console.error(`[juneButtons] native buttons failed (${error?.message}), sending text:`, error?.message)
		// Media first: the plain media message carries the same ONE
		// caption, so the fallback does not add a second caption text.
		if (MEDIA_KINDS.some(candidate => payload[candidate])) {
			try {
				const plain = plainContent(payload)
				if (keepFancy) plain.__keepFancy = true
				if (payload.__skipCommonFooter === true) plain.__skipCommonFooter = true
				return await sock.sendMessage(jid, plain, opts)
			} catch (_) {
				/* fall through to the text fallback */
			}
		}
		return sock.sendMessage(jid, { text: fallbackText(payload, rows), ...(keepFancy ? { __keepFancy: true } : {}) }, opts)
	}
}

/** gifted-btns `sendButtons` equivalent. */
const sendButtons = (sock, jid, payload, opts) => send(sock, jid, payload, opts)

/** gifted-btns `sendInteractiveMessage` equivalent. */
const sendInteractiveMessage = (sock, jid, payload, opts) => send(sock, jid, payload, opts)

/**
 * Id of the row the user tapped, from any button reply shape WhatsApp sends:
 * template quick reply, buttons response, list response or a native-flow reply
 * (whose params are JSON).
 */
const getButtonReplyId = msg => {
	const m = msg?.message || {}
	const fromNativeFlow = m.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson

	if (fromNativeFlow) {
		try {
			const params = typeof fromNativeFlow === 'string' ? JSON.parse(fromNativeFlow) : fromNativeFlow
			return params.id || params.selectedId || params.selected_id || null
		} catch {
			return fromNativeFlow
		}
	}

	return (
		m.buttonsResponseMessage?.selectedButtonId ||
		m.templateButtonReplyMessage?.selectedId ||
		m.listResponseMessage?.singleSelectReply?.selectedRowId ||
		null
	)
}

module.exports = {
	sendButtons,
	sendInteractiveMessage,
	getButtonReplyId,
	toRow,
	labelOf,
	rowsOf,
	buildContent,
	mediaContent,
	plainContent,
	fallbackText,
}
