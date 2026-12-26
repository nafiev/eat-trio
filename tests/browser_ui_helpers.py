"""Test-only navigation helpers for intentionally collapsed advanced fields."""
def editable(page,key):
    element=page.locator('[data-draft-field="'+key+'"]')
    element.wait_for(state='attached')
    if not element.is_visible():
        details=element.locator('xpath=ancestor::details[1]')
        assert details.count()==1,key
        details.locator(':scope > summary').click()
    assert element.is_visible(),key
    return element
def open_settings(page,view):
    if not page.locator('.page-settings').count():
        page.locator('.bottom-nav [data-view="settings"]').click()
    page.locator('.settings-menu [data-view="'+view+'"]').click()
    page.locator('.page-'+view).wait_for()
