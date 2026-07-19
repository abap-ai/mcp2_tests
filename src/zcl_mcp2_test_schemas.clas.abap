"! <p class="shorttext synchronized">MCP2 schema integration test server</p>
"! Dedicated catalog for complex, large, and DDIC-derived schema coverage.
CLASS zcl_mcp2_test_schemas DEFINITION
  PUBLIC
  INHERITING FROM zcl_mcp2_tool_server_base FINAL
  CREATE PUBLIC.

  PUBLIC SECTION.
    METHODS zif_mcp2_server~get_name        REDEFINITION.
    METHODS zif_mcp2_server~get_version     REDEFINITION.
    METHODS zif_mcp2_server~get_instructions REDEFINITION.

  PROTECTED SECTION.
    METHODS define_tools REDEFINITION.
    METHODS call_tool REDEFINITION.

  PRIVATE SECTION.
    CONSTANTS wide_property_count TYPE i VALUE 120.
    CONSTANTS deep_level_count TYPE i VALUE 8.

    METHODS build_complex_schema
      RETURNING VALUE(result) TYPE REF TO zif_mcp2_ajson
      RAISING zcx_mcp2_ajson_error.

    METHODS build_wide_schema
      RETURNING VALUE(result) TYPE REF TO zif_mcp2_ajson
      RAISING zcx_mcp2_ajson_error.

    METHODS build_deep_schema
      RETURNING VALUE(result) TYPE REF TO zif_mcp2_ajson
      RAISING zcx_mcp2_ajson_error.

    METHODS build_ddic_schema
      RETURNING VALUE(result) TYPE REF TO zif_mcp2_ajson
      RAISING zcx_mcp2_ajson_error.

ENDCLASS.


CLASS zcl_mcp2_test_schemas IMPLEMENTATION.
  METHOD zif_mcp2_server~get_name.
    result = `mcp2-test-schemas` ##NO_TEXT.
  ENDMETHOD.

  METHOD zif_mcp2_server~get_version.
    result = `1.0.0` ##NO_TEXT.
  ENDMETHOD.

  METHOD zif_mcp2_server~get_instructions.
    result = `Schema builder, validator, scale, and DDIC integration fixtures.` ##NO_TEXT.
  ENDMETHOD.

  METHOD define_tools.
    result = VALUE #(
      ( name         = `schema_complex`
        title        = `Complex Schema`
        description  = `Closed nested schema covering patterns, bounds, arrays, and required fields.`
        input_schema = build_complex_schema( ) )
      ( name         = `schema_wide`
        title        = `Wide Schema`
        description  = `Closed schema with 120 alternating string and integer properties.`
        input_schema = build_wide_schema( ) )
      ( name         = `schema_deep`
        title        = `Deep Schema`
        description  = `Schema with eight nested required object levels.`
        input_schema = build_deep_schema( ) )
      ( name         = `schema_ddic`
        title        = `DDIC Schema`
        description  = `Schema derived from the stable ZMCP2_SERVERS dictionary table.`
        input_schema = build_ddic_schema( ) ) ) ##NO_TEXT.
  ENDMETHOD.

  METHOD call_tool.
    CASE request->get_name( ).
      WHEN `schema_complex` OR `schema_wide` OR `schema_deep` OR `schema_ddic` ##NO_TEXT.
        result = zcl_mcp2_resp_call_tool=>text( |accepted:{ request->get_name( ) }| ) ##NO_TEXT.
    ENDCASE.
  ENDMETHOD.

  METHOD build_complex_schema.
    DATA builder TYPE REF TO zcl_mcp2_schema_builder.
    builder = NEW zcl_mcp2_schema_builder( additional_properties = abap_false ).
    builder->add_string( name       = `code`
                         description = `Uppercase business code`
                         required    = abap_true
                         min_length  = 3
                         max_length  = 8
                         pattern     = `^[A-Z]+$` ) ##NO_TEXT.
    builder->add_integer( name = `quantity` required = abap_true minimum = 1 maximum = 100 ).
    builder->add_number( name = `ratio` minimum = '0.0' maximum = '1.0' ).
    builder->add_boolean( name = `enabled` ).
    builder->add_string_array( name         = `tags`
                               min_items     = 1
                               max_items     = 4
                               item_pattern  = `^[a-z]+$` ) ##NO_TEXT.
    builder->begin_object( name = `metadata` required = abap_true
                           additional_properties = abap_false ).
    builder->add_string( name = `owner` required = abap_true min_length = 1 ).
    builder->begin_object( name = `audit` additional_properties = abap_false ).
    builder->add_string( name = `created_on` pattern = `^[0-9]{8}$` ).
    builder->end_object( ).
    builder->end_object( ).
    builder->begin_array( name = `records` min_items = 1 max_items = 5
                          additional_properties = abap_false ).
    builder->add_string( name = `id` required = abap_true pattern = `^[A-Z0-9]+$` ).
    builder->add_integer( name = `value` required = abap_true minimum = 0 ).
    builder->end_array( ).
    result = builder->to_json( ).
  ENDMETHOD.

  METHOD build_wide_schema.
    DATA builder TYPE REF TO zcl_mcp2_schema_builder.
    builder = NEW zcl_mcp2_schema_builder( additional_properties = abap_false ).
    DO wide_property_count TIMES.
      DATA(name) = |field_{ sy-index }|.
      IF sy-index MOD 2 = 0.
        builder->add_integer( name = name minimum = 0 maximum = 1000000 ).
      ELSE.
        builder->add_string( name = name max_length = 40 ).
      ENDIF.
    ENDDO.
    result = builder->to_json( ).
  ENDMETHOD.

  METHOD build_deep_schema.
    DATA builder TYPE REF TO zcl_mcp2_schema_builder.
    builder = NEW zcl_mcp2_schema_builder( additional_properties = abap_false ).
    DO deep_level_count TIMES.
      builder->begin_object( name = |level_{ sy-index }| required = abap_true
                             additional_properties = abap_false ).
    ENDDO.
    builder->add_string( name = `leaf` required = abap_true pattern = `^done$` ).
    DO deep_level_count TIMES.
      builder->end_object( ).
    ENDDO.
    result = builder->to_json( ).
  ENDMETHOD.

  METHOD build_ddic_schema.
    DATA overrides TYPE zcl_mcp2_schema_builder_ddic=>field_overrides.
    overrides = VALUE #(
      ( field_path = `class` name = `handler_class`
        description = `ABAP class implementing the MCP server` ) ) ##NO_TEXT.
    TRY.
        result = NEW zcl_mcp2_schema_builder_ddic(
          structure_name = `ZMCP2_SERVERS`
          overrides      = overrides )->to_json( ).
      CATCH zcx_mcp2_ddic_error INTO DATA(ddic_error).
        zcx_mcp2_ajson_error=>raise( ddic_error->get_text( ) ).
    ENDTRY.
  ENDMETHOD.

ENDCLASS.
