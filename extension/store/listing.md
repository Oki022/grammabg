# Chrome Web Store listing

Build the package with `npm run build:extension` and upload `dist-extension-<version>.zip`.

- Category: Tools
- Languages: Bulgarian (default), English
- Privacy policy: https://grammabg.com/privacy
- Pictures: `screenshot-bg.png`, `screenshot-en.png` (1280x800), `tile.png` (440x280)

## Bulgarian

Поправя правописа, граматиката и запетаите на български там, където пишете: в пощата, във формуляри и в социални мрежи.

Как работи:
1. Изберете текст или щракнете в полето, в което пишете.
2. Натиснете десния бутон и „Поправи с GrammaBG“, или натиснете Alt+G.
3. Вижте всяка поправка и защо е направена. Върнете тази, с която не сте съгласни.
4. Заменете текста с едно натискане. Удебелените думи и връзките остават.

Ако напишете текста на друг език, получавате го на български.

Безплатно: 10 проверки на ден, без регистрация. Разширението не чете страниците, които посещавате. Изпраща само текста, за който сте поискали поправка.

## English

Corrects Bulgarian spelling, grammar and commas where you write: in your mail, in forms and on social networks.

How it works:
1. Select a text or click into the field where you write.
2. Press the right mouse button and "Correct with GrammaBG", or press Alt+G.
3. See every correction and the reason for it. Turn back the ones you do not agree with.
4. Replace the text with one click. Bold words and links stay.

If you write the text in another language, you get it in Bulgarian.

Free: 10 checks a day, no account needed. The extension does not read the pages you visit. It sends only the text you want corrected.

## Why each permission is needed

- `activeTab`, `scripting`: opens the correction panel in the current page after the user asks for it, reads the selected text and writes the corrected text back.
- `contextMenus`: the "Correct with GrammaBG" entry in the right-click menu.
- `storage`: a random installation number for the free daily limit, and the sign-in of the user.

Single purpose: correcting Bulgarian text that the user selects or writes. No remote code is used.
