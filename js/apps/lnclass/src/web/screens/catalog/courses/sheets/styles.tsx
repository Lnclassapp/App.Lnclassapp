import prepareSheet from "#web/styles/generated/prepare_sheet.css?url"

/** `stylesheet_link_tag "prepare_sheet"` : React la pose une seule fois dans l'en-tête, et la page attend qu'elle soit là. */
export const SheetStyles = () => <link rel="stylesheet" href={prepareSheet} precedence="default" />
