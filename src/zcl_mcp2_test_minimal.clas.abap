"! <p class="shorttext synchronized">MCP2 minimal test server</p>
"! No capabilities — used only for connection and protocol tests.
CLASS zcl_mcp2_test_minimal DEFINITION
  PUBLIC
  INHERITING FROM zcl_mcp2_server_base FINAL
  CREATE PUBLIC.

  PUBLIC SECTION.
    METHODS zif_mcp2_server~get_name    REDEFINITION.
    METHODS zif_mcp2_server~get_version REDEFINITION.

ENDCLASS.


CLASS zcl_mcp2_test_minimal IMPLEMENTATION.
  METHOD zif_mcp2_server~get_name.
    result = `mcp2-test-minimal` ##NO_TEXT.
  ENDMETHOD.

  METHOD zif_mcp2_server~get_version.
    result = `1.0.0` ##NO_TEXT.
  ENDMETHOD.

ENDCLASS.
