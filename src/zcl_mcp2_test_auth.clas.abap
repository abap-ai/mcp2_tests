"! <p class="shorttext synchronized">MCP2 endpoint authorization test server</p>
"! Exercises zif_mcp2_server~check_authorization. The class is registered
"! twice - TEST/ALLOWED and TEST/DENIED - and grants only the first, so the
"! suite can prove three things with one implementation: that a denial answers
"! HTTP 403 before any handler runs, that a grant is unaffected, and that the
"! routed SERVER path segment really reaches the hook.
CLASS zcl_mcp2_test_auth DEFINITION
  PUBLIC
  INHERITING FROM zcl_mcp2_tool_server_base FINAL
  CREATE PUBLIC.

  PUBLIC SECTION.
    METHODS zif_mcp2_server~get_name            REDEFINITION.
    METHODS zif_mcp2_server~get_version         REDEFINITION.
    METHODS zif_mcp2_server~check_authorization REDEFINITION.

  PROTECTED SECTION.
    METHODS define_tools REDEFINITION.
    METHODS call_tool REDEFINITION.

ENDCLASS.


CLASS zcl_mcp2_test_auth IMPLEMENTATION.
  METHOD zif_mcp2_server~get_name.
    result = `mcp2-test-auth` ##NO_TEXT.
  ENDMETHOD.

  METHOD zif_mcp2_server~get_version.
    result = `1.0.0` ##NO_TEXT.
  ENDMETHOD.

  METHOD zif_mcp2_server~check_authorization.
    " A real server would run an AUTHORITY-CHECK here. Deciding on the routed
    " server segment keeps the test deterministic and independent of which
    " user the suite authenticates as.
    result = xsdbool( server = `ALLOWED` ) ##NO_TEXT.
  ENDMETHOD.

  METHOD define_tools.
    " One trivial tool, so the granted registration has something to call and
    " the denied one has something it must never reach.
    result = VALUE #( ( name         = `whoami`
                        title        = `Who am I`
                        description  = `Returns the authorized server name.`
                        input_schema = NEW zcl_mcp2_schema_builder( )->to_json( ) ) ) ##NO_TEXT.
  ENDMETHOD.

  METHOD call_tool.
    result = zcl_mcp2_resp_call_tool=>text(
        |authorized: { zif_mcp2_server~get_name( ) } tool: { request->get_name( ) }| ) ##NO_TEXT.
  ENDMETHOD.

ENDCLASS.
